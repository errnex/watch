import { deadlineIn, isExpired, mapLimit, withTimeout } from "../async";
import {
  APPROVAL_FOR_ALL_TOPIC,
  APPROVAL_TOPIC,
  CHAINS,
  EVM_CHAIN_IDS,
  PERMIT2_ADDRESS,
  padTopicAddress,
  revokeCashUrl,
  topicToAddress,
} from "../chains";
import {
  erc20Allowance,
  erc20Metadata,
  evmBlockNumber,
  evmGetLogsChunked,
  isApprovedForAll,
} from "../evm";
import { isUnlimitedAllowance } from "../format";
import { assessSpender } from "../risk";
import { flushRpcHealth } from "../rpc/failover";
import { solanaTokenAccounts } from "../solana";
import { readStore, saveApprovals } from "../store";
import type { ApprovalRecord, ChainId, EvmChainId, RiskSeverity, Wallet } from "../types";
import { COMMON_SPENDERS } from "./spenders";

const APPROVAL_SCAN_BUDGET_MS = 40_000;
const CHAIN_SCAN_BUDGET_MS = 18_000;
const LOOKBACK_BLOCKS: Record<EvmChainId, bigint> = {
  ethereum: 20_000n,
  base: 30_000n,
  arbitrum: 40_000n,
  optimism: 30_000n,
  bsc: 30_000n,
  polygon: 30_000n,
  avalanche: 20_000n,
};

const spenderRiskCache = new Map<string, Promise<{ malicious: boolean; notes: string[] }>>();

export async function scanAllApprovals(budgetMs = APPROVAL_SCAN_BUDGET_MS): Promise<ApprovalRecord[]> {
  const deadline = deadlineIn(budgetMs);
  const store = await readStore();
  const nested = await mapLimit(store.wallets, 2, (wallet) =>
    scanWalletApprovals(wallet, store.chainConfigs, deadline, store.tokens),
  );
  const approvals = nested.flat();
  await saveApprovals(approvals);
  await flushRpcHealth();
  return approvals;
}

export async function scanWalletApprovals(
  wallet: Wallet,
  chainConfigs?: { chainId: ChainId; enabled: boolean }[],
  deadline = deadlineIn(CHAIN_SCAN_BUDGET_MS * 2),
  tokens = undefined as { walletId: string; chainId: ChainId; kind: string; contractOrMint: string; symbol: string }[] | undefined,
): Promise<ApprovalRecord[]> {
  const store = chainConfigs && tokens ? null : await readStore();
  const configs = chainConfigs ?? store!.chainConfigs;
  const holdings = tokens ?? store!.tokens;
  const enabled = new Set(
    configs.filter((item) => item.enabled).map((item) => item.chainId),
  );
  if (wallet.kind === "solana") {
    if (!enabled.has("solana")) return [];
    return scanSolanaDelegates(wallet);
  }

  const nested = await Promise.all(
    EVM_CHAIN_IDS.filter((chainId) => enabled.has(chainId)).map(async (chainId) => {
      if (isExpired(deadline)) return [];
      try {
        const chainDeadline = Math.min(deadline, Date.now() + CHAIN_SCAN_BUDGET_MS);
        return await scanEvmApprovals(wallet, chainId, chainDeadline, holdings);
      } catch {
        return [];
      }
    }),
  );
  return nested.flat();
}

async function scanEvmApprovals(
  wallet: Wallet,
  chainId: EvmChainId,
  deadline: number,
  holdings: { walletId: string; chainId: ChainId; kind: string; contractOrMint: string; symbol: string }[],
): Promise<ApprovalRecord[]> {
  const chain = CHAINS[chainId];
  const latest = await evmBlockNumber(chainId);
  const lookback = LOOKBACK_BLOCKS[chainId];
  const fromBlock = latest > lookback ? latest - lookback : 0n;
  const ownerTopic = padTopicAddress(wallet.address);
  const heldTokens = holdings.filter(
    (token) =>
      token.walletId === wallet.id &&
      token.chainId === chainId &&
      token.kind === "erc20",
  );
  const candidates = new Map<string, { token: string; spender: string; kind: ApprovalRecord["kind"]; symbol?: string }>();

  const remember = (
    token: string,
    spender: string,
    kind: ApprovalRecord["kind"],
    symbol?: string,
  ) => {
    const key = `${token.toLowerCase()}:${spender.toLowerCase()}:${kind}`;
    if (!candidates.has(key)) candidates.set(key, { token, spender, kind, symbol });
  };

  await mapLimit(heldTokens, 4, async (token) => {
    if (isExpired(deadline)) return;
    for (const spender of COMMON_SPENDERS[chainId]) {
      if (isExpired(deadline)) return;
      try {
        const allowance = await erc20Allowance(chainId, token.contractOrMint, wallet.address, spender);
        if (allowance > 0n) {
          remember(
            token.contractOrMint,
            spender,
            spender.toLowerCase() === PERMIT2_ADDRESS.toLowerCase() ? "permit2" : "erc20",
            token.symbol,
          );
        }
      } catch {
        // Skip spenders that cannot be queried on this RPC.
      }
    }
  });

  const logOptions = { deadline, initialSpan: 2_000n };
  try {
    const erc20Logs = await collectApprovalLogs(
      chainId,
      fromBlock,
      latest,
      [APPROVAL_TOPIC, ownerTopic],
      heldTokens.map((token) => token.contractOrMint),
      logOptions,
    );
    for (const log of erc20Logs) {
      if (log.topics.length < 3) continue;
      remember(log.address, topicToAddress(log.topics[2]), "erc20");
    }
  } catch {
    // Partial results from spender checks still count.
  }

  try {
    const nftLogs = await collectApprovalLogs(
      chainId,
      fromBlock,
      latest,
      [APPROVAL_FOR_ALL_TOPIC, ownerTopic],
      [],
      logOptions,
    );
    for (const log of nftLogs) {
      if (log.topics.length < 3) continue;
      remember(log.address, topicToAddress(log.topics[2]), "erc721", "NFT");
    }
  } catch {
    // NFT logs are optional when a chain RPC rejects topic-only queries.
  }

  try {
    const permit2Logs = await evmGetLogsChunked(
      chainId,
      fromBlock,
      latest,
      [APPROVAL_TOPIC, ownerTopic],
      PERMIT2_ADDRESS,
      logOptions,
    );
    for (const log of permit2Logs) {
      if (log.topics.length < 3) continue;
      remember(PERMIT2_ADDRESS, topicToAddress(log.topics[2]), "permit2", "Permit2");
    }
  } catch {
    // Permit2 is not deployed on every chain.
  }

  const records = await mapLimit([...candidates.values()], 6, async (candidate) => {
    if (isExpired(deadline)) return null;
    if (candidate.kind === "erc721") {
      const active = await isApprovedForAll(
        chainId,
        candidate.token,
        wallet.address,
        candidate.spender,
      );
      if (!active) return null;
      return buildEvmApproval({
        wallet,
        chainId,
        kind: "erc721",
        tokenAddress: candidate.token,
        tokenSymbol: candidate.symbol || "NFT",
        spender: candidate.spender,
        allowance: "all",
      });
    }

    let allowance = 0n;
    try {
      allowance = await erc20Allowance(
        chainId,
        candidate.token,
        wallet.address,
        candidate.spender,
      );
    } catch {
      return null;
    }
    if (allowance === 0n) return null;
    const meta =
      candidate.symbol && candidate.symbol !== "UNKNOWN"
        ? { symbol: candidate.symbol }
        : await erc20Metadata(chainId, candidate.token);
    return buildEvmApproval({
      wallet,
      chainId,
      kind:
        candidate.kind === "permit2" ||
        candidate.token.toLowerCase() === PERMIT2_ADDRESS.toLowerCase()
          ? "permit2"
          : "erc20",
      tokenAddress: candidate.token,
      tokenSymbol: meta.symbol,
      spender: candidate.spender,
      allowance: candidate.kind === "permit2" ? "permit2" : allowance.toString(),
    });
  });

  return records
    .filter((record): record is ApprovalRecord => Boolean(record))
    .map((record) => ({ ...record, chainName: chain.name }));
}

async function collectApprovalLogs(
  chainId: EvmChainId,
  fromBlock: bigint,
  toBlock: bigint,
  topics: (string | null)[],
  tokenAddresses: string[],
  options: { deadline?: number; initialSpan?: bigint },
) {
  try {
    return await evmGetLogsChunked(chainId, fromBlock, toBlock, topics, undefined, options);
  } catch {
    if (tokenAddresses.length === 0) return [];
    const nested = await mapLimit(tokenAddresses.slice(0, 12), 3, async (address) => {
      if (isExpired(options.deadline)) return [];
      try {
        return await evmGetLogsChunked(chainId, fromBlock, toBlock, topics, address, options);
      } catch {
        return [];
      }
    });
    return nested.flat();
  }
}

async function buildEvmApproval(input: {
  wallet: Wallet;
  chainId: EvmChainId;
  kind: ApprovalRecord["kind"];
  tokenAddress: string;
  tokenSymbol: string;
  spender: string;
  allowance: string;
}): Promise<ApprovalRecord> {
  const chain = CHAINS[input.chainId];
  const unlimited =
    input.allowance === "all" ||
    input.allowance === "permit2" ||
    isUnlimitedAllowance(input.allowance);
  const spenderRisk = await cachedSpenderRisk(input.chainId, input.spender);
  const reasons: string[] = [];
  if (unlimited) reasons.push("Unlimited or collection-wide approval");
  reasons.push(...spenderRisk.notes);
  if (spenderRisk.notes.some((note) => note.includes("not verified"))) {
    reasons.push("Spender contract is unverified");
  }
  const severity = scoreSeverity(unlimited, spenderRisk.malicious, reasons);
  if (reasons.length === 0) reasons.push("Active on-chain approval");
  return {
    id: `${input.wallet.id}:${input.chainId}:${input.tokenAddress}:${input.spender}:${input.kind}`,
    walletId: input.wallet.id,
    walletLabel: input.wallet.label,
    walletAddress: input.wallet.address,
    chainId: input.chainId,
    chainName: chain.name,
    kind: input.kind,
    tokenAddress: input.tokenAddress,
    tokenSymbol: input.tokenSymbol,
    spenderOrDelegate: input.spender,
    allowance: input.allowance,
    unlimited,
    severity,
    reasons,
    revokeUrl: revokeCashUrl(input.wallet.address, chain.evmChainId!),
    revokeHint: "Open Revoke.cash, connect a wallet that can sign, and revoke this spender.",
    updatedAt: new Date().toISOString(),
  };
}

async function cachedSpenderRisk(chainId: EvmChainId, spender: string) {
  const key = `${chainId}:${spender.toLowerCase()}`;
  const cached = spenderRiskCache.get(key);
  if (cached) return cached;
  const pending = withTimeout(assessSpender(chainId, spender), 2500, {
    malicious: false,
    notes: ["Spender risk check timed out"],
  });
  spenderRiskCache.set(key, pending);
  return pending;
}

async function scanSolanaDelegates(wallet: Wallet): Promise<ApprovalRecord[]> {
  const accounts = await solanaTokenAccounts(wallet.address);
  const records: ApprovalRecord[] = [];
  for (const account of accounts) {
    if (!account.delegate || !account.delegatedAmount || account.delegatedAmount === "0") {
      continue;
    }
    const unlimited = account.delegatedAmount === account.amount;
    const reasons = [
      "Active SPL token delegate can transfer the delegated amount",
      unlimited ? "Delegated amount covers the full token account balance" : "Partial delegate amount",
    ];
    records.push({
      id: `${wallet.id}:solana:${account.pubkey}:${account.delegate}`,
      walletId: wallet.id,
      walletLabel: wallet.label,
      walletAddress: wallet.address,
      chainId: "solana",
      chainName: "Solana",
      kind: "spl-delegate",
      tokenAddress: account.mint,
      tokenSymbol: account.mint.slice(0, 4),
      spenderOrDelegate: account.delegate,
      allowance: account.delegatedAmount,
      unlimited,
      severity: unlimited ? "HIGH" : "MEDIUM",
      reasons,
      revokeUrl: `https://solscan.io/account/${wallet.address}`,
      revokeHint:
        "Revoke the delegate in a Solana wallet token manager (Phantom/Solflare) or by submitting a Revoke instruction for this token account. Browser dApp Connect state is not stored on-chain.",
      updatedAt: new Date().toISOString(),
    });
  }
  return records;
}

function scoreSeverity(
  unlimited: boolean,
  malicious: boolean,
  reasons: string[],
): RiskSeverity {
  if (malicious || (unlimited && reasons.some((reason) => /unverified|not verified/i.test(reason)))) {
    return "HIGH";
  }
  if (unlimited || reasons.some((reason) => /EOA|not verified/i.test(reason))) {
    return "MEDIUM";
  }
  return "LOW";
}

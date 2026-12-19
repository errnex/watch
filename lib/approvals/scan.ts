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
import { solanaTokenAccounts } from "../solana";
import { readStore, saveApprovals } from "../store";
import type { ApprovalRecord, ChainId, EvmChainId, RiskSeverity, Wallet } from "../types";

export async function scanAllApprovals(): Promise<ApprovalRecord[]> {
  const store = await readStore();
  const approvals: ApprovalRecord[] = [];
  for (const wallet of store.wallets) {
    approvals.push(...(await scanWalletApprovals(wallet, store.chainConfigs)));
  }
  await saveApprovals(approvals);
  return approvals;
}

export async function scanWalletApprovals(
  wallet: Wallet,
  chainConfigs?: { chainId: ChainId; enabled: boolean }[],
): Promise<ApprovalRecord[]> {
  const configs = chainConfigs ?? (await readStore()).chainConfigs;
  const enabled = new Set(
    configs.filter((item) => item.enabled).map((item) => item.chainId),
  );
  if (wallet.kind === "solana") {
    if (!enabled.has("solana")) return [];
    return scanSolanaDelegates(wallet);
  }
  const nested = await Promise.all(
    EVM_CHAIN_IDS.filter((chainId) => enabled.has(chainId)).map(async (chainId) => {
      try {
        return await scanEvmApprovals(wallet, chainId);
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
): Promise<ApprovalRecord[]> {
  const chain = CHAINS[chainId];
  const latest = await evmBlockNumber(chainId);
  const lookback = latest > 8_000n ? latest - 8_000n : 0n;
  const ownerTopic = padTopicAddress(wallet.address);
  const records: ApprovalRecord[] = [];
  const seen = new Set<string>();

  const erc20Logs = await evmGetLogsChunked(chainId, lookback, latest, [
    APPROVAL_TOPIC,
    ownerTopic,
  ]);
  for (const log of erc20Logs) {
    if (log.topics.length < 3) continue;
    const spender = topicToAddress(log.topics[2]);
    const key = `${log.address.toLowerCase()}:${spender.toLowerCase()}:erc20`;
    if (seen.has(key)) continue;
    seen.add(key);
    let allowance = 0n;
    try {
      allowance = await erc20Allowance(chainId, log.address, wallet.address, spender);
    } catch {
      continue;
    }
    if (allowance === 0n) continue;
    const meta = await erc20Metadata(chainId, log.address);
    records.push(
      await buildEvmApproval({
        wallet,
        chainId,
        kind: log.address.toLowerCase() === PERMIT2_ADDRESS.toLowerCase() ? "permit2" : "erc20",
        tokenAddress: log.address,
        tokenSymbol: meta.symbol,
        spender,
        allowance: allowance.toString(),
      }),
    );
  }

  const nftLogs = await evmGetLogsChunked(chainId, lookback, latest, [
    APPROVAL_FOR_ALL_TOPIC,
    ownerTopic,
  ]);
  for (const log of nftLogs) {
    if (log.topics.length < 3) continue;
    const operator = topicToAddress(log.topics[2]);
    const key = `${log.address.toLowerCase()}:${operator.toLowerCase()}:nft`;
    if (seen.has(key)) continue;
    seen.add(key);
    const active = await isApprovedForAll(chainId, log.address, wallet.address, operator);
    if (!active) continue;
    records.push(
      await buildEvmApproval({
        wallet,
        chainId,
        kind: "erc721",
        tokenAddress: log.address,
        tokenSymbol: "NFT",
        spender: operator,
        allowance: "all",
      }),
    );
  }

  try {
    const permit2Logs = await evmGetLogsChunked(
      chainId,
      lookback,
      latest,
      [APPROVAL_TOPIC, ownerTopic],
      PERMIT2_ADDRESS,
    );
    for (const log of permit2Logs) {
      if (log.topics.length < 3) continue;
      const spender = topicToAddress(log.topics[2]);
      const key = `${PERMIT2_ADDRESS.toLowerCase()}:${spender.toLowerCase()}:permit2`;
      if (seen.has(key)) continue;
      seen.add(key);
      records.push(
        await buildEvmApproval({
          wallet,
          chainId,
          kind: "permit2",
          tokenAddress: PERMIT2_ADDRESS,
          tokenSymbol: "Permit2",
          spender,
          allowance: "permit2",
        }),
      );
    }
  } catch {
    // Permit2 is not deployed on every chain.
  }

  return records.map((record) => ({ ...record, chainName: chain.name }));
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
  const spenderRisk = await assessSpender(input.chainId, input.spender);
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

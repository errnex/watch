import { deadlineIn, isExpired, mapLimit, withTimeout } from "../async";
import { flushRpcHealth } from "../rpc/failover";
import { CHAINS, EVM_CHAIN_IDS, TRANSFER_TOPIC, padTopicAddress } from "../chains";
import { evmBlockNumber, evmGetBalance, evmGetLogsChunked, erc20Balance, erc20Metadata } from "../evm";
import { formatUnits } from "../format";
import { assessEvmToken, assessSolanaMint, nativeRisk } from "../risk";
import { solanaBalance, solanaMintSymbol, solanaTokenAccounts } from "../solana";
import { readStore, saveTokens } from "../store";
import { fetchIndexedEvmTokens } from "./indexers";
import type { ChainId, EvmChainId, TokenHolding, TokenStatus, Wallet } from "../types";

let scanLock: Promise<TokenHolding[]> | null = null;

export async function scanAllTokens(budgetMs = 35_000): Promise<TokenHolding[]> {
  if (scanLock) return scanLock;
  scanLock = (async () => {
    const deadline = deadlineIn(budgetMs);
    const store = await readStore();
    const nested = await mapLimit(store.wallets, 2, (wallet) =>
      scanWalletTokens(wallet, store.chainConfigs, deadline, store.tokens),
    );
    const holdings = nested.flat();
    await saveTokens(holdings);
    await flushRpcHealth();
    return holdings;
  })().finally(() => {
    scanLock = null;
  });
  return scanLock;
}

export async function scanWalletTokens(
  wallet: Wallet,
  chainConfigs = undefined as
    | { chainId: ChainId; enabled: boolean }[]
    | undefined,
  deadline = deadlineIn(30_000),
  previousTokens: TokenHolding[] = [],
): Promise<TokenHolding[]> {
  const configs = chainConfigs ?? (await readStore()).chainConfigs;
  const enabled = new Set(
    configs.filter((item) => item.enabled).map((item) => item.chainId),
  );
  if (wallet.kind === "solana") {
    if (!enabled.has("solana")) return [];
    try {
      return await withTimeout(scanSolanaWallet(wallet), 12_000, previousFor(previousTokens, wallet.id, "solana"));
    } catch (error) {
      return previousFor(previousTokens, wallet.id, "solana").length
        ? previousFor(previousTokens, wallet.id, "solana")
        : [errorHolding(wallet, "ethereum", error)].map((item) => ({
            ...item,
            id: `${wallet.id}:solana:error`,
            chainId: "solana" as const,
            chainName: "Solana",
            symbol: "SOL",
            name: "Solana",
            decimals: 9,
          }));
    }
  }

  const chainResults = await Promise.all(
    EVM_CHAIN_IDS.filter((chainId) => enabled.has(chainId)).map(async (chainId) => {
      const previous = previousFor(previousTokens, wallet.id, chainId);
      if (isExpired(deadline)) return previous.length ? previous : [errorHolding(wallet, chainId, new Error("Scan budget exhausted"))];
      try {
        return await withTimeout(
          scanEvmWallet(wallet, chainId),
          12_000,
          previous.length ? previous : [errorHolding(wallet, chainId, new Error("Chain scan timed out"))],
        );
      } catch (error) {
        return previous.length ? previous : [errorHolding(wallet, chainId, error)];
      }
    }),
  );
  return chainResults
    .flat()
    .filter((item) => item.rawBalance !== "0" || item.kind === "native");
}

async function scanEvmWallet(wallet: Wallet, chainId: EvmChainId): Promise<TokenHolding[]> {
  const chain = CHAINS[chainId];
  const now = new Date().toISOString();
  const native = await evmGetBalance(chainId, wallet.address);
  const holdings: TokenHolding[] = [
    {
      id: `${wallet.id}:${chainId}:native`,
      walletId: wallet.id,
      walletLabel: wallet.label,
      walletAddress: wallet.address,
      chainId,
      chainName: chain.name,
      kind: "native",
      contractOrMint: "native",
      symbol: chain.nativeSymbol,
      name: chain.nativeName,
      decimals: chain.decimals,
      rawBalance: native.toString(),
      formattedBalance: formatUnits(native, chain.decimals),
      status: nativeRisk().status,
      riskNotes: nativeRisk().notes,
      updatedAt: now,
    },
  ];

  const discovered = new Map<string, { symbol: string; name: string; decimals: number; raw?: string }>();
  const previous = (await readStore()).tokens.filter(
    (token) =>
      token.walletId === wallet.id &&
      token.chainId === chainId &&
      token.kind === "erc20",
  );
  for (const token of previous) {
    discovered.set(token.contractOrMint.toLowerCase(), {
      symbol: token.symbol,
      name: token.name,
      decimals: token.decimals,
    });
  }
  for (const contract of POPULAR_TOKENS[chainId] ?? []) {
    if (!discovered.has(contract)) {
      discovered.set(contract, { symbol: "UNKNOWN", name: "Unknown token", decimals: 18 });
    }
  }
  const indexed = await fetchIndexedEvmTokens(chainId, wallet.address);
  for (const token of indexed) {
    discovered.set(token.contract.toLowerCase(), token);
  }

  if (indexed.length === 0) {
    try {
      const latest = await evmBlockNumber(chainId);
      const lookback = latest > 600n ? latest - 600n : 0n;
      const incoming = await evmGetLogsChunked(chainId, lookback, latest, [
        TRANSFER_TOPIC,
        null,
        padTopicAddress(wallet.address),
      ]);
      const outgoing = await evmGetLogsChunked(chainId, lookback, latest, [
        TRANSFER_TOPIC,
        padTopicAddress(wallet.address),
      ]);
      for (const log of [...incoming, ...outgoing]) {
        const key = log.address.toLowerCase();
        if (!discovered.has(key)) {
          discovered.set(key, { symbol: "UNKNOWN", name: "Unknown token", decimals: 18 });
        }
      }
    } catch {
      // Indexers still provide holdings when log scans are restricted.
    }
  }

  const discoveredTokens = await mapLimit([...discovered.entries()], 8, async ([contract, meta]) => {
    try {
      const raw = meta.raw ?? (await erc20Balance(chainId, contract, wallet.address)).toString();
      if (raw === "0") return null;
      const needsMetadata =
        meta.symbol === "UNKNOWN" ||
        (POPULAR_TOKENS[chainId] ?? []).includes(contract);
      const resolved = needsMetadata ? await erc20Metadata(chainId, contract) : meta;
      resolved.symbol = sanitizeLabel(resolved.symbol) || "UNKNOWN";
      resolved.name = sanitizeLabel(resolved.name) || "Unknown token";
      const risk = await withTimeout(assessEvmToken(chainId, contract), 6000, {
        status: "UNVERIFIED" as TokenStatus,
        notes: ["Risk check timed out"],
      });
      return {
        id: `${wallet.id}:${chainId}:${contract}`,
        walletId: wallet.id,
        walletLabel: wallet.label,
        walletAddress: wallet.address,
        chainId,
        chainName: chain.name,
        kind: "erc20" as const,
        contractOrMint: contract,
        symbol: resolved.symbol,
        name: resolved.name,
        decimals: resolved.decimals,
        rawBalance: raw,
        formattedBalance: formatUnits(raw, resolved.decimals),
        status: risk.status,
        riskNotes: risk.notes,
        updatedAt: now,
      } satisfies TokenHolding;
    } catch {
      return null;
    }
  });

  for (const token of discoveredTokens) {
    if (token) holdings.push(token);
  }
  return holdings;
}

async function scanSolanaWallet(wallet: Wallet): Promise<TokenHolding[]> {
  const chain = CHAINS.solana;
  const now = new Date().toISOString();
  const lamports = await solanaBalance(wallet.address);
  const holdings: TokenHolding[] = [
    {
      id: `${wallet.id}:solana:native`,
      walletId: wallet.id,
      walletLabel: wallet.label,
      walletAddress: wallet.address,
      chainId: "solana",
      chainName: chain.name,
      kind: "native",
      contractOrMint: "native",
      symbol: "SOL",
      name: "Solana",
      decimals: 9,
      rawBalance: lamports.toString(),
      formattedBalance: formatUnits(lamports, 9),
      status: "VERIFIED",
      riskNotes: ["Native chain asset"],
      updatedAt: now,
    },
  ];

  const accounts = (await solanaTokenAccounts(wallet.address)).filter(
    (account) => account.amount !== "0",
  );
  const tokenHoldings = await mapLimit(accounts, 6, async (account) => {
    const meta = await solanaMintSymbol(account.mint);
    const risk = await withTimeout(assessSolanaMint(account.mint), 6000, {
      status: "UNVERIFIED" as TokenStatus,
      notes: ["Risk check timed out"],
    });
    return {
      id: `${wallet.id}:solana:${account.pubkey}`,
      walletId: wallet.id,
      walletLabel: wallet.label,
      walletAddress: wallet.address,
      chainId: "solana" as const,
      chainName: chain.name,
      kind: account.program,
      contractOrMint: account.mint,
      symbol: meta.symbol,
      name: meta.name,
      decimals: account.decimals,
      rawBalance: account.amount,
      formattedBalance: formatUnits(account.amount, account.decimals),
      status: risk.status,
      riskNotes: risk.notes,
      updatedAt: now,
    } satisfies TokenHolding;
  });
  holdings.push(...tokenHoldings);
  return holdings;
}

function sanitizeLabel(value: string): string {
  return value.replace(/\0/g, "").trim();
}

const POPULAR_TOKENS: Partial<Record<EvmChainId, string[]>> = {
  ethereum: [
    "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
    "0xdac17f958d2ee523a2206206994597c13d831ec7",
    "0x6b175474e89094c44da98b954eedeac495271d0f",
    "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
  ],
  base: [
    "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    "0x4200000000000000000000000000000000000006",
  ],
  arbitrum: [
    "0xaf88d065e77c8cc2239327c5edb3a432268e5831",
    "0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9",
    "0x912ce59144191c1204e64559fe8253a0e49e6548",
  ],
  optimism: [
    "0x0b2c639c533813f4aa9d7837caf62653d097ff85",
    "0x4200000000000000000000000000000000000006",
  ],
  bsc: [
    "0x55d398326f99059ff775485246999027b3197955",
    "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
    "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c",
  ],
  polygon: [
    "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
    "0xc2132d05d31c914a87c6611c10748aeb04b58e8f",
    "0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270",
  ],
  avalanche: [
    "0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e",
    "0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c7",
  ],
};

function previousFor(tokens: TokenHolding[], walletId: string, chainId: ChainId): TokenHolding[] {
  return tokens.filter((token) => token.walletId === walletId && token.chainId === chainId);
}

function errorHolding(wallet: Wallet, chainId: EvmChainId, error: unknown): TokenHolding {
  const chain = CHAINS[chainId];
  return {
    id: `${wallet.id}:${chainId}:error`,
    walletId: wallet.id,
    walletLabel: wallet.label,
    walletAddress: wallet.address,
    chainId,
    chainName: chain.name,
    kind: "native",
    contractOrMint: "native",
    symbol: chain.nativeSymbol,
    name: chain.nativeName,
    decimals: chain.decimals,
    rawBalance: "0",
    formattedBalance: "unavailable",
    status: "UNVERIFIED",
    riskNotes: [error instanceof Error ? error.message : "Scan failed"],
    updatedAt: new Date().toISOString(),
  };
}

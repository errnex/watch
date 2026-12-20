import { ALL_CHAIN_IDS } from "../chains";
import type { ChainRpcConfig, StoreData } from "../types";

export function defaultChainConfigs(): ChainRpcConfig[] {
  return ALL_CHAIN_IDS.map((chainId) => ({
    chainId,
    enabled: true,
    customRpcs: [],
  }));
}

export function emptyStore(): StoreData {
  return {
    wallets: [],
    transfers: [],
    checkpoints: [],
    tokens: [],
    approvals: [],
    chainConfigs: defaultChainConfigs(),
    rpcHealth: [],
    lastScanAt: null,
  };
}

export const STORE_LIMITS = {
  transfers: 200,
  tokens: 300,
  approvals: 150,
} as const;

export function compactStore(data: StoreData): StoreData {
  return {
    ...data,
    transfers: data.transfers.slice(0, STORE_LIMITS.transfers),
    tokens: data.tokens.slice(0, STORE_LIMITS.tokens).map((token) => ({
      ...token,
      riskNotes: token.riskNotes.slice(0, 6).map((note) => note.slice(0, 160)),
    })),
    approvals: data.approvals.slice(0, STORE_LIMITS.approvals).map((approval) => ({
      ...approval,
      reasons: approval.reasons.slice(0, 6).map((reason) => reason.slice(0, 160)),
    })),
    rpcHealth: [],
  };
}

export function normalizeStore(raw: Partial<StoreData> | null | undefined): StoreData {
  const base = emptyStore();
  if (!raw) return base;
  const configs = defaultChainConfigs().map((fallback) => {
    const existing = raw.chainConfigs?.find((item) => item.chainId === fallback.chainId);
    return existing
      ? {
          chainId: fallback.chainId,
          enabled: existing.enabled !== false,
          customRpcs: Array.isArray(existing.customRpcs) ? existing.customRpcs : [],
        }
      : fallback;
  });
  return compactStore({
    wallets: raw.wallets ?? [],
    transfers: raw.transfers ?? [],
    checkpoints: raw.checkpoints ?? [],
    tokens: raw.tokens ?? [],
    approvals: raw.approvals ?? [],
    chainConfigs: configs,
    rpcHealth: [],
    lastScanAt: raw.lastScanAt ?? null,
  });
}

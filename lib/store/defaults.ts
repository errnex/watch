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
  return {
    wallets: raw.wallets ?? [],
    transfers: raw.transfers ?? [],
    checkpoints: raw.checkpoints ?? [],
    tokens: raw.tokens ?? [],
    approvals: raw.approvals ?? [],
    chainConfigs: configs,
    rpcHealth: raw.rpcHealth ?? [],
    lastScanAt: raw.lastScanAt ?? null,
  };
}

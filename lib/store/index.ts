import { randomUUID } from "node:crypto";
import { addressesEqual, validateAddress } from "../addresses";
import { ALL_CHAIN_IDS } from "../chains";
import type {
  ApprovalRecord,
  ChainId,
  ChainRpcConfig,
  Checkpoint,
  RpcEndpointHealth,
  StoreData,
  TokenHolding,
  TransferEvent,
  Wallet,
} from "../types";
import { JsonStore } from "./json-store";
import { RedisStore, redisCredentials } from "./redis-store";

export interface KeyValueStore {
  read(): Promise<StoreData>;
  write(data: StoreData): Promise<void>;
  update(mutator: (data: StoreData) => StoreData | Promise<StoreData>): Promise<StoreData>;
}

let overrideStore: KeyValueStore | null = null;
let rememberedChainConfigs: StoreData["chainConfigs"] | null = null;

export function setStoreForTests(store: KeyValueStore | null): void {
  overrideStore = store;
  rememberedChainConfigs = null;
}

export function createStore(): KeyValueStore {
  if (overrideStore) return overrideStore;
  if (redisCredentials()) return new RedisStore();
  return new JsonStore();
}

export function storeBackendName(): "redis" | "json" {
  if (overrideStore) return "json";
  return redisCredentials() ? "redis" : "json";
}

export async function readStore(): Promise<StoreData> {
  const data = await createStore().read();
  rememberChainConfigs(data.chainConfigs);
  return data;
}

export function rememberChainConfigs(configs: StoreData["chainConfigs"]): void {
  rememberedChainConfigs = configs;
}

export function getRememberedChainConfigs(): StoreData["chainConfigs"] | null {
  return rememberedChainConfigs;
}

export async function updateStore(
  mutator: (data: StoreData) => StoreData | Promise<StoreData>,
): Promise<StoreData> {
  const next = await createStore().update(mutator);
  rememberChainConfigs(next.chainConfigs);
  return next;
}

export async function listWallets(): Promise<Wallet[]> {
  const data = await readStore();
  return data.wallets;
}

export async function addWallet(address: string, label?: string): Promise<Wallet> {
  const validation = validateAddress(address);
  if (!validation.ok || !validation.normalized || !validation.kind) {
    throw new Error(validation.error || "Invalid address.");
  }
  const now = new Date().toISOString();
  let created: Wallet | null = null;
  await updateStore((data) => {
    const duplicate = data.wallets.find((wallet) =>
      addressesEqual(wallet.address, validation.normalized!),
    );
    if (duplicate) {
      throw new Error("That address is already being tracked.");
    }
    created = {
      id: randomUUID(),
      address: validation.normalized!,
      label: (label || "").trim() || defaultLabel(validation.normalized!, validation.kind!),
      kind: validation.kind!,
      createdAt: now,
      updatedAt: now,
    };
    return { ...data, wallets: [...data.wallets, created] };
  });
  return created!;
}

export async function updateWallet(
  id: string,
  patch: { label?: string; address?: string },
): Promise<Wallet> {
  let updated: Wallet | null = null;
  await updateStore((data) => {
    const index = data.wallets.findIndex((wallet) => wallet.id === id);
    if (index < 0) throw new Error("Wallet not found.");
    const current = data.wallets[index];
    let address = current.address;
    let kind = current.kind;
    if (patch.address && patch.address.trim() !== current.address) {
      const validation = validateAddress(patch.address);
      if (!validation.ok || !validation.normalized || !validation.kind) {
        throw new Error(validation.error || "Invalid address.");
      }
      const duplicate = data.wallets.find(
        (wallet) =>
          wallet.id !== id && addressesEqual(wallet.address, validation.normalized!),
      );
      if (duplicate) throw new Error("That address is already being tracked.");
      address = validation.normalized;
      kind = validation.kind;
    }
    updated = {
      ...current,
      address,
      kind,
      label: patch.label !== undefined ? patch.label.trim() || current.label : current.label,
      updatedAt: new Date().toISOString(),
    };
    const wallets = [...data.wallets];
    wallets[index] = updated;
    return { ...data, wallets };
  });
  return updated!;
}

export async function removeWallet(target: string): Promise<Wallet> {
  let removed: Wallet | null = null;
  await updateStore((data) => {
    const wallet = findWallet(data.wallets, target);
    if (!wallet) throw new Error("Wallet not found.");
    removed = wallet;
    return {
      ...data,
      wallets: data.wallets.filter((item) => item.id !== wallet.id),
      tokens: data.tokens.filter((item) => item.walletId !== wallet.id),
      approvals: data.approvals.filter((item) => item.walletId !== wallet.id),
      transfers: data.transfers.filter((item) => item.walletId !== wallet.id),
      checkpoints: data.checkpoints.filter((item) => item.walletId !== wallet.id),
    };
  });
  return removed!;
}

export function findWallet(wallets: Wallet[], target: string): Wallet | undefined {
  const needle = target.trim();
  return wallets.find(
    (wallet) =>
      wallet.id === needle ||
      wallet.label.toLowerCase() === needle.toLowerCase() ||
      addressesEqual(wallet.address, needle),
  );
}

export async function saveTokens(tokens: TokenHolding[]): Promise<void> {
  await updateStore((data) => ({ ...data, tokens }));
}

export async function saveApprovals(approvals: ApprovalRecord[]): Promise<void> {
  await updateStore((data) => ({ ...data, approvals }));
}

export async function appendTransfers(events: TransferEvent[]): Promise<TransferEvent[]> {
  if (events.length === 0) return [];
  let inserted: TransferEvent[] = [];
  await updateStore((data) => {
    const seen = new Set(data.transfers.map((item) => item.id));
    inserted = events.filter((item) => !seen.has(item.id));
    const transfers = [...inserted, ...data.transfers].slice(0, 200);
    return { ...data, transfers };
  });
  return inserted;
}

export async function upsertCheckpoints(checkpoints: Checkpoint[]): Promise<void> {
  await updateStore((data) => {
    const next = [...data.checkpoints];
    for (const checkpoint of checkpoints) {
      const index = next.findIndex(
        (item) =>
          item.walletId === checkpoint.walletId && item.chainId === checkpoint.chainId,
      );
      if (index >= 0) next[index] = checkpoint;
      else next.push(checkpoint);
    }
    return { ...data, checkpoints: next };
  });
}

export async function saveRpcHealth(health: RpcEndpointHealth[]): Promise<void> {
  void health;
  // RPC health stays in process memory. Persisting it would burn the Upstash command quota.
}

export async function updateChainConfig(
  chainId: ChainId,
  patch: Partial<Pick<ChainRpcConfig, "enabled" | "customRpcs">>,
): Promise<ChainRpcConfig> {
  let updated: ChainRpcConfig | null = null;
  await updateStore((data) => {
    const chainConfigs = data.chainConfigs.map((config) => {
      if (config.chainId !== chainId) return config;
      updated = {
        ...config,
        enabled: patch.enabled ?? config.enabled,
        customRpcs: patch.customRpcs ?? config.customRpcs,
      };
      return updated;
    });
    if (!updated && ALL_CHAIN_IDS.includes(chainId)) {
      updated = {
        chainId,
        enabled: patch.enabled ?? true,
        customRpcs: patch.customRpcs ?? [],
      };
      chainConfigs.push(updated);
    }
    return { ...data, chainConfigs };
  });
  if (!updated) throw new Error("Unknown chain.");
  return updated;
}

export async function markScanned(): Promise<void> {
  await updateStore((data) => ({ ...data, lastScanAt: new Date().toISOString() }));
}

function defaultLabel(address: string, kind: string): string {
  const prefix = kind === "solana" ? "SOL" : "EVM";
  return `${prefix} ${address.slice(0, 6)}`;
}

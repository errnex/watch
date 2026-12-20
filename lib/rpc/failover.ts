import { CHAINS } from "../chains";
import { fetchWithTimeout } from "../http";
import { readStore, saveRpcHealth } from "../store";
import type { ChainId, RpcEndpointHealth } from "../types";
import {
  DEFAULT_TIMEOUT_MS,
  emptyHealth,
  markFailure,
  markSuccess,
  rankEndpoints,
} from "./health";

export interface JsonRpcSuccess<T> {
  jsonrpc: string;
  id: number;
  result: T;
}

export interface JsonRpcFailure {
  jsonrpc: string;
  id: number;
  error: { code: number; message: string; data?: unknown };
}

export type FetchLike = typeof fetch;

interface FailoverOptions {
  timeoutMs?: number;
  fetchImpl?: FetchLike;
  now?: () => number;
  persist?: boolean;
}

const memoryHealth = new Map<string, RpcEndpointHealth>();
const topicLogUnsupported = new Set<string>();
let storeCache: { expires: number; data: Awaited<ReturnType<typeof readStore>> } | null = null;

function healthKey(chainId: ChainId, url: string): string {
  return `${chainId}::${url}`;
}

export function resetRpcHealthForTests(): void {
  memoryHealth.clear();
  topicLogUnsupported.clear();
  storeCache = null;
}

async function readStoreCached() {
  if (storeCache && storeCache.expires > Date.now()) return storeCache.data;
  const data = await readStore();
  storeCache = { expires: Date.now() + 2500, data };
  return data;
}

export async function flushRpcHealth(): Promise<void> {
  if (memoryHealth.size === 0) return;
  try {
    const store = await readStore();
    const merged = new Map(
      store.rpcHealth.map((item) => [healthKey(item.chainId, item.url), item]),
    );
    for (const health of memoryHealth.values()) {
      merged.set(healthKey(health.chainId, health.url), health);
    }
    await saveRpcHealth([...merged.values()]);
    storeCache = null;
  } catch {
    // Health persistence is best-effort; in-memory failover still works.
  }
}

export async function listRpcUrls(chainId: ChainId): Promise<{ url: string; custom: boolean }[]> {
  const store = await readStoreCached();
  const config = store.chainConfigs.find((item) => item.chainId === chainId);
  const defaults = CHAINS[chainId].defaultRpcs.map((url) => ({ url, custom: false }));
  const custom = (config?.customRpcs ?? []).map((url) => ({ url, custom: true }));
  const seen = new Set<string>();
  return [...custom, ...defaults].filter((item) => {
    if (seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  });
}

export async function getChainHealth(chainId: ChainId): Promise<RpcEndpointHealth[]> {
  const urls = await listRpcUrls(chainId);
  const store = await readStoreCached();
  return urls.map(({ url, custom }) => {
    const cached = memoryHealth.get(healthKey(chainId, url));
    const persisted = store.rpcHealth.find(
      (item) => item.chainId === chainId && item.url === url,
    );
    return cached ?? persisted ?? emptyHealth(chainId, url, custom);
  });
}

export async function rpcCall<T>(
  chainId: ChainId,
  method: string,
  params: unknown[] = [],
  options: FailoverOptions = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const now = options.now ?? Date.now;
  const fetchImpl = options.fetchImpl ?? fetch;
  const persist = options.persist ?? false;
  const endpoints = await getChainHealth(chainId);
  if (endpoints.length === 0) {
    throw new Error(`No RPC endpoints configured for ${chainId}.`);
  }

  const topicOnlyLogs =
    method === "eth_getLogs" &&
    !(params[0] && typeof params[0] === "object" && "address" in (params[0] as Record<string, unknown>));
  const ordered = rankEndpoints(endpoints, now()).filter((endpoint) =>
    topicOnlyLogs ? !topicLogUnsupported.has(healthKey(chainId, endpoint.url)) : true,
  );
  const candidates = ordered.length > 0 ? ordered : rankEndpoints(endpoints, now());
  let lastError: Error | null = null;

  for (const endpoint of candidates) {
    const started = now();
    try {
      const result = await invokeRpc<T>(
        endpoint.url,
        method,
        params,
        timeoutMs,
        fetchImpl,
      );
      const latency = Math.max(0, now() - started);
      await recordHealth(markSuccess(endpoint, latency, now()), persist);
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      lastError = error instanceof Error ? error : new Error(message);
      if (topicOnlyLogs && /specify an address|address in your request/i.test(message)) {
        topicLogUnsupported.add(healthKey(chainId, endpoint.url));
      }
      if (isEndpointFailure(message)) {
        await recordHealth(markFailure(endpoint, message, now()), persist);
      }
    }
  }

  throw lastError ?? new Error(`All RPC endpoints failed for ${chainId}.`);
}

export async function probeChain(
  chainId: ChainId,
  options: FailoverOptions = {},
): Promise<RpcEndpointHealth[]> {
  const method = chainId === "solana" ? "getHealth" : "eth_blockNumber";
  const endpoints = await getChainHealth(chainId);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const now = options.now ?? Date.now;
  const fetchImpl = options.fetchImpl ?? fetch;
  const persist = options.persist ?? true;

  for (const endpoint of endpoints) {
    const started = now();
    try {
      await invokeRpc(endpoint.url, method, [], timeoutMs, fetchImpl);
      await recordHealth(markSuccess(endpoint, Math.max(0, now() - started), now()), false);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await recordHealth(markFailure(endpoint, message, now()), false);
    }
  }
  if (persist) await flushRpcHealth();
  return getChainHealth(chainId);
}

async function invokeRpc<T>(
  url: string,
  method: string,
  params: unknown[],
  timeoutMs: number,
  fetchImpl: FetchLike,
): Promise<T> {
  const response = await fetchWithTimeoutImpl(
    fetchImpl,
    url,
    {
      method: "POST",
      headers: { "content-type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    },
    timeoutMs,
  );

  if (response.status === 429 || response.status >= 500) {
    throw new Error(`HTTP ${response.status} from ${url}`);
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${url}`);
  }

  const payload = (await response.json()) as JsonRpcSuccess<T> | JsonRpcFailure;
  if ("error" in payload && payload.error) {
    throw new Error(`JSON-RPC error ${payload.error.code}: ${payload.error.message}`);
  }
  if (!("result" in payload)) {
    throw new Error(`Malformed JSON-RPC response from ${url}`);
  }
  return payload.result;
}

async function fetchWithTimeoutImpl(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  if (fetchImpl === fetch) {
    return fetchWithTimeout(url, init, timeoutMs);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Request timed out after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function isEndpointFailure(message: string): boolean {
  return !/range|too large|exceed|specify an address|archive|limited to|method not found|invalid params/i.test(
    message,
  );
}

async function recordHealth(health: RpcEndpointHealth, persist: boolean): Promise<void> {
  memoryHealth.set(healthKey(health.chainId, health.url), health);
  if (!persist) return;
  await flushRpcHealth();
}

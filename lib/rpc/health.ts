import type { ChainId, RpcEndpointHealth, RpcHealthStatus } from "../types";

export const DEFAULT_TIMEOUT_MS = 8000;
export const DEGRADED_LATENCY_MS = 2500;

export function emptyHealth(
  chainId: ChainId,
  url: string,
  custom: boolean,
): RpcEndpointHealth {
  return {
    url,
    chainId,
    custom,
    status: "healthy",
    latencyMs: null,
    lastError: null,
    lastCheckedAt: null,
    consecutiveFailures: 0,
    cooldownUntil: null,
    successes: 0,
    failures: 0,
  };
}

export function cooldownMs(consecutiveFailures: number): number {
  if (consecutiveFailures >= 5) return 180_000;
  if (consecutiveFailures >= 3) return 45_000;
  return 10_000;
}

export function isCoolingDown(health: RpcEndpointHealth, now = Date.now()): boolean {
  return Boolean(health.cooldownUntil && health.cooldownUntil > now);
}

export function markSuccess(
  health: RpcEndpointHealth,
  latencyMs: number,
  now = Date.now(),
): RpcEndpointHealth {
  const status: RpcHealthStatus =
    latencyMs >= DEGRADED_LATENCY_MS ? "degraded" : "healthy";
  return {
    ...health,
    status,
    latencyMs,
    lastError: null,
    lastCheckedAt: new Date(now).toISOString(),
    consecutiveFailures: 0,
    cooldownUntil: null,
    successes: health.successes + 1,
  };
}

export function markFailure(
  health: RpcEndpointHealth,
  error: string,
  now = Date.now(),
): RpcEndpointHealth {
  const consecutiveFailures = health.consecutiveFailures + 1;
  const status: RpcHealthStatus = consecutiveFailures >= 3 ? "down" : "degraded";
  return {
    ...health,
    status,
    lastError: error.slice(0, 240),
    lastCheckedAt: new Date(now).toISOString(),
    consecutiveFailures,
    cooldownUntil: now + cooldownMs(consecutiveFailures),
    failures: health.failures + 1,
  };
}

export function rankEndpoints(endpoints: RpcEndpointHealth[], now = Date.now()): RpcEndpointHealth[] {
  const available = endpoints.filter((item) => !isCoolingDown(item, now));
  const pool = available.length > 0 ? available : endpoints;
  return [...pool].sort((a, b) => {
    const statusScore = (status: RpcHealthStatus) =>
      status === "healthy" ? 0 : status === "degraded" ? 1 : 2;
    const byStatus = statusScore(a.status) - statusScore(b.status);
    if (byStatus !== 0) return byStatus;
    const latencyA = a.latencyMs ?? 9_999;
    const latencyB = b.latencyMs ?? 9_999;
    if (latencyA !== latencyB) return latencyA - latencyB;
    return a.failures - b.failures;
  });
}

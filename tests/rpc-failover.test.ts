import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cooldownMs, markFailure, markSuccess, rankEndpoints } from "../lib/rpc/health";
import { resetRpcHealthForTests, rpcCall } from "../lib/rpc/failover";
import { setStoreForTests } from "../lib/store";
import { useTempStore } from "./setup-store";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("RPC health helpers", () => {
  it("marks high latency as degraded and failures into cooldown", () => {
    const base = {
      url: "https://rpc.example",
      chainId: "ethereum" as const,
      custom: false,
      status: "healthy" as const,
      latencyMs: null,
      lastError: null,
      lastCheckedAt: null,
      consecutiveFailures: 0,
      cooldownUntil: null,
      successes: 0,
      failures: 0,
    };
    expect(markSuccess(base, 120).status).toBe("healthy");
    expect(markSuccess(base, 3000).status).toBe("degraded");
    const failed = markFailure(base, "timeout", 1_000);
    expect(failed.status).toBe("degraded");
    expect(failed.cooldownUntil).toBe(1_000 + cooldownMs(1));
    const down = markFailure(markFailure(failed, "timeout", 2_000), "timeout", 3_000);
    expect(down.status).toBe("down");
  });

  it("ranks healthy low-latency endpoints first", () => {
    const ranked = rankEndpoints([
      {
        url: "slow",
        chainId: "ethereum",
        custom: false,
        status: "healthy",
        latencyMs: 800,
        lastError: null,
        lastCheckedAt: null,
        consecutiveFailures: 0,
        cooldownUntil: null,
        successes: 1,
        failures: 0,
      },
      {
        url: "fast",
        chainId: "ethereum",
        custom: false,
        status: "healthy",
        latencyMs: 40,
        lastError: null,
        lastCheckedAt: null,
        consecutiveFailures: 0,
        cooldownUntil: null,
        successes: 1,
        failures: 0,
      },
    ]);
    expect(ranked[0].url).toBe("fast");
  });
});

describe("RPC failover engine", () => {
  beforeEach(async () => {
    resetRpcHealthForTests();
    await useTempStore();
  });

  afterEach(() => {
    setStoreForTests(null);
    resetRpcHealthForTests();
  });

  it("fails over immediately after HTTP 500 and returns the next healthy result", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("publicnode.com")) {
        return jsonResponse({ error: "nope" }, 500);
      }
      return jsonResponse({ jsonrpc: "2.0", id: 1, result: "0x10" });
    };

    const result = await rpcCall<string>("ethereum", "eth_blockNumber", [], {
      fetchImpl,
      persist: false,
      timeoutMs: 1000,
    });
    expect(result).toBe("0x10");
    expect(calls.length).toBeGreaterThan(1);
  });

  it("fails over on HTTP 429, timeout, and JSON-RPC errors", async () => {
    let attempt = 0;
    const fetchImpl: typeof fetch = async (_input, init) => {
      attempt += 1;
      if (attempt === 1) return jsonResponse({ error: "rate" }, 429);
      if (attempt === 2) {
        return new Promise((_, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const error = new Error("aborted");
            error.name = "AbortError";
            reject(error);
          });
        });
      }
      if (attempt === 3) {
        return jsonResponse({
          jsonrpc: "2.0",
          id: 1,
          error: { code: -32005, message: "limit exceeded" },
        });
      }
      return jsonResponse({ jsonrpc: "2.0", id: 1, result: "ok" });
    };

    const result = await rpcCall<string>("ethereum", "eth_blockNumber", [], {
      fetchImpl,
      persist: false,
      timeoutMs: 30,
    });
    expect(result).toBe("ok");
    expect(attempt).toBeGreaterThanOrEqual(4);
  });
});

import { describe, expect, it } from "vitest";
import { decodeStorePayload, redisCredentials } from "../lib/store/redis-store";
import { emptyStore } from "../lib/store/defaults";

describe("redis store helpers", () => {
  it("reads Upstash/Vercel KV aliases", () => {
    const previous = {
      upstashUrl: process.env.UPSTASH_REDIS_REST_URL,
      upstashToken: process.env.UPSTASH_REDIS_REST_TOKEN,
      kvUrl: process.env.KV_REST_API_URL,
      kvToken: process.env.KV_REST_API_TOKEN,
    };
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    process.env.KV_REST_API_URL = "https://example.upstash.io";
    process.env.KV_REST_API_TOKEN = "kv-token";
    expect(redisCredentials()).toEqual({
      url: "https://example.upstash.io",
      token: "kv-token",
    });
    process.env.UPSTASH_REDIS_REST_URL = previous.upstashUrl;
    process.env.UPSTASH_REDIS_REST_TOKEN = previous.upstashToken;
    process.env.KV_REST_API_URL = previous.kvUrl;
    process.env.KV_REST_API_TOKEN = previous.kvToken;
  });

  it("decodes both JSON strings and already-parsed Upstash objects", () => {
    const store = emptyStore();
    store.wallets = [
      {
        id: "1",
        address: "0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed",
        label: "Treasury",
        kind: "evm",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ];
    expect(decodeStorePayload(JSON.stringify(store)).wallets).toHaveLength(1);
    expect(decodeStorePayload(store).wallets[0]?.label).toBe("Treasury");
    expect(decodeStorePayload(null).wallets).toEqual([]);
  });
});

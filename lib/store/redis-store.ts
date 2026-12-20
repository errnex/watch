import { randomUUID } from "node:crypto";
import { Redis } from "@upstash/redis";
import { compactStore, emptyStore, normalizeStore } from "./defaults";
import { friendlyStoreError } from "./errors";
import type { StoreData } from "../types";

const STORE_KEY = "wallet-watch:store";
const LOCK_KEY = "wallet-watch:lock";
const LOCK_TTL_MS = 15_000;
const LOCK_WAIT_MS = 8_000;

export function redisCredentials(): { url: string; token: string } | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
  if (!url || !token) return null;
  return { url, token };
}

export function decodeStorePayload(raw: unknown): StoreData {
  if (!raw) return emptyStore();
  if (typeof raw === "string") {
    try {
      return normalizeStore(JSON.parse(raw) as StoreData);
    } catch {
      return emptyStore();
    }
  }
  if (typeof raw === "object") {
    return normalizeStore(raw as StoreData);
  }
  return emptyStore();
}

export class RedisStore {
  private readonly redis: Redis;

  constructor(credentials = redisCredentials()) {
    if (!credentials) {
      throw new Error("Redis credentials are not configured.");
    }
    this.redis = new Redis({
      url: credentials.url,
      token: credentials.token,
      automaticDeserialization: true,
      retry: { retries: 1 },
    });
  }

  async read(): Promise<StoreData> {
    try {
      const raw = await this.redis.get<StoreData | string>(STORE_KEY);
      return decodeStorePayload(raw);
    } catch (error) {
      throw new Error(friendlyStoreError(error, "Could not read the wallet store."));
    }
  }

  async write(data: StoreData): Promise<void> {
    try {
      await this.redis.set(STORE_KEY, JSON.stringify(compactStore(normalizeStore(data))));
    } catch (error) {
      throw new Error(friendlyStoreError(error, "Could not save the wallet store."));
    }
  }

  async update(mutator: (data: StoreData) => StoreData | Promise<StoreData>): Promise<StoreData> {
    return this.withLock(async () => {
      const current = await this.read();
      const next = compactStore(normalizeStore(await mutator(current)));
      await this.write(next);
      return next;
    });
  }

  private async withLock<T>(fn: () => Promise<T>): Promise<T> {
    const token = randomUUID();
    const started = Date.now();
    while (Date.now() - started < LOCK_WAIT_MS) {
      let acquired: unknown;
      try {
        acquired = await this.redis.set(LOCK_KEY, token, {
          nx: true,
          px: LOCK_TTL_MS,
        });
      } catch (error) {
        throw new Error(friendlyStoreError(error, "Could not lock the wallet store."));
      }
      if (acquired === "OK") {
        try {
          return await fn();
        } finally {
          try {
            const current = await this.redis.get<string>(LOCK_KEY);
            if (current === token) await this.redis.del(LOCK_KEY);
          } catch {
            // Lock expiry releases abandoned writers.
          }
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 40 + Math.floor(Math.random() * 40)));
    }
    return fn();
  }
}

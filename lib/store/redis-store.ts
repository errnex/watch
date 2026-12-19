import { Redis } from "@upstash/redis";
import { emptyStore, normalizeStore } from "./defaults";
import type { StoreData } from "../types";

const STORE_KEY = "wallet-watch:store";

export function redisCredentials(): { url: string; token: string } | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
  if (!url || !token) return null;
  return { url, token };
}

export class RedisStore {
  private readonly redis: Redis;

  constructor(credentials = redisCredentials()) {
    if (!credentials) {
      throw new Error("Redis credentials are not configured.");
    }
    this.redis = new Redis({ url: credentials.url, token: credentials.token });
  }

  async read(): Promise<StoreData> {
    const raw = await this.redis.get<StoreData | string>(STORE_KEY);
    if (!raw) return emptyStore();
    if (typeof raw === "string") {
      return normalizeStore(JSON.parse(raw) as StoreData);
    }
    return normalizeStore(raw);
  }

  async write(data: StoreData): Promise<void> {
    await this.redis.set(STORE_KEY, data);
  }

  async update(mutator: (data: StoreData) => StoreData | Promise<StoreData>): Promise<StoreData> {
    const current = await this.read();
    const next = normalizeStore(await mutator(current));
    await this.write(next);
    return next;
  }
}

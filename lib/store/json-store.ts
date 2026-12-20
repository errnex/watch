import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { compactStore, emptyStore, normalizeStore } from "./defaults";
import type { StoreData } from "../types";

const locks = new Map<string, Promise<void>>();

async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve();
  let release: () => void = () => undefined;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  locks.set(
    key,
    previous.then(() => current),
  );
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === current) locks.delete(key);
  }
}

export function resolveJsonStorePath(): string {
  if (process.env.WALLET_WATCH_STORE_PATH) {
    return process.env.WALLET_WATCH_STORE_PATH;
  }
  if (process.env.VERCEL) {
    return path.join("/tmp", "wallet-watch-store.json");
  }
  return path.join(process.cwd(), ".data", "store.json");
}

export class JsonStore {
  constructor(private readonly filePath = resolveJsonStorePath()) {}

  async read(): Promise<StoreData> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      return normalizeStore(JSON.parse(raw) as StoreData);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return emptyStore();
      throw error;
    }
  }

  async write(data: StoreData): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(compactStore(normalizeStore(data)), null, 2), "utf8");
  }

  async update(mutator: (data: StoreData) => StoreData | Promise<StoreData>): Promise<StoreData> {
    return withLock(this.filePath, async () => {
      const current = await this.read();
      const next = normalizeStore(await mutator(current));
      await this.write(next);
      return next;
    });
  }
}

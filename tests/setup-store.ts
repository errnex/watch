import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { JsonStore } from "../lib/store/json-store";
import { setStoreForTests } from "../lib/store";

export async function useTempStore(): Promise<JsonStore> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "wallet-watch-"));
  const store = new JsonStore(path.join(dir, "store.json"));
  setStoreForTests(store);
  return store;
}

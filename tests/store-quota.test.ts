import { afterEach, describe, expect, it } from "vitest";
import { friendlyStoreError, isRedisQuotaError } from "../lib/store/errors";
import { compactStore, emptyStore } from "../lib/store/defaults";
import { setStoreForTests, type KeyValueStore } from "../lib/store";
import { pollTransfers } from "../lib/transfers/poll";
import { shouldPersistPoll } from "../lib/transfers/poll-persist";
import type { StoreData } from "../lib/types";

describe("Redis quota errors", () => {
  it("detects Upstash fixed-plan limit errors", () => {
    const error = new Error(
      'ERR This database has reached current Fixed plan limits. Please upgrade manually or enable auto upgrade on Upstash Console, command was: [["get","wallet-watch:store"]]',
    );
    expect(isRedisQuotaError(error)).toBe(true);
    expect(friendlyStoreError(error)).toMatch(/Upstash Redis free plan limit/i);
    expect(friendlyStoreError(error)).not.toMatch(/command was/i);
  });
});

describe("compact store", () => {
  it("caps activity, holdings, and approvals and drops persisted RPC health", () => {
    const store = emptyStore();
    store.rpcHealth = [
      {
        url: "https://rpc.example",
        chainId: "ethereum",
        custom: false,
        status: "healthy",
        latencyMs: 12,
        lastError: null,
        lastCheckedAt: null,
        consecutiveFailures: 0,
        cooldownUntil: null,
        successes: 9,
        failures: 0,
      },
    ];
    store.transfers = Array.from({ length: 250 }, (_, index) => ({
      id: `t${index}`,
      walletId: "w",
      walletLabel: "W",
      walletAddress: "0x1",
      chainId: "ethereum" as const,
      chainName: "Ethereum",
      direction: "IN" as const,
      txHash: `0x${index}`,
      tokenSymbol: "ETH",
      tokenContract: "native",
      amount: "1",
      status: "VERIFIED" as const,
      explorerUrl: "https://example",
      timestamp: "2026-01-01T00:00:00.000Z",
    }));
    const compacted = compactStore(store);
    expect(compacted.rpcHealth).toEqual([]);
    expect(compacted.transfers).toHaveLength(200);
  });
});

describe("idle poll persistence", () => {
  it("skips writes when checkpoints are fresh and nothing new arrived", () => {
    const now = Date.parse("2026-12-20T08:00:00.000Z");
    expect(
      shouldPersistPoll({
        walletCount: 2,
        newTransferCount: 0,
        missingCheckpoint: false,
        lastCheckpointSavedAt: "2026-12-20T07:50:00.000Z",
        now,
      }),
    ).toBe(false);
  });

  it("persists when a transfer arrives or checkpoints are older than 15 minutes", () => {
    const now = Date.parse("2026-12-20T08:00:00.000Z");
    expect(
      shouldPersistPoll({
        walletCount: 1,
        newTransferCount: 1,
        missingCheckpoint: false,
        lastCheckpointSavedAt: "2026-12-20T07:59:00.000Z",
        now,
      }),
    ).toBe(true);
    expect(
      shouldPersistPoll({
        walletCount: 1,
        newTransferCount: 0,
        missingCheckpoint: false,
        lastCheckpointSavedAt: "2026-12-20T07:40:00.000Z",
        now,
      }),
    ).toBe(true);
  });

  it("does not write when no wallets are tracked", () => {
    expect(
      shouldPersistPoll({
        walletCount: 0,
        newTransferCount: 0,
        missingCheckpoint: true,
        lastCheckpointSavedAt: null,
        now: Date.now(),
      }),
    ).toBe(false);
  });
});

describe("poll Redis command count", () => {
  afterEach(() => {
    setStoreForTests(null);
  });

  it("reads once and writes nothing when no wallets are tracked", async () => {
    const counts = { reads: 0, writes: 0 };
    const data = emptyStore();
    const store: KeyValueStore = {
      read: async () => {
        counts.reads += 1;
        return data;
      },
      write: async () => {
        counts.writes += 1;
      },
      update: async (mutator) => {
        counts.writes += 1;
        return mutator(data);
      },
    };
    setStoreForTests(store);
    const result = await pollTransfers();
    expect(result.scannedWallets).toBe(0);
    expect(counts).toEqual({ reads: 1, writes: 0 });
  });

  it("skips the write when wallets exist, chains are idle, and checkpoints are fresh", async () => {
    const counts = { reads: 0, writes: 0 };
    const data: StoreData = emptyStore();
    data.wallets = [
      {
        id: "w1",
        address: "0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed",
        label: "Treasury",
        kind: "evm",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ];
    data.chainConfigs = data.chainConfigs.map((config) => ({ ...config, enabled: false }));
    data.lastScanAt = new Date().toISOString();
    data.checkpoints = [
      {
        walletId: "w1",
        chainId: "ethereum",
        blockNumber: "1",
        updatedAt: data.lastScanAt,
      },
    ];
    const store: KeyValueStore = {
      read: async () => {
        counts.reads += 1;
        return structuredClone(data);
      },
      write: async () => {
        counts.writes += 1;
      },
      update: async (mutator) => {
        counts.writes += 1;
        return mutator(structuredClone(data));
      },
    };
    setStoreForTests(store);
    await pollTransfers();
    expect(counts).toEqual({ reads: 1, writes: 0 });
  });
});

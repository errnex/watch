import { deadlineIn, isExpired, mapLimit } from "../async";
import {
  CHAINS,
  EVM_CHAIN_IDS,
  TRANSFER_TOPIC,
  padTopicAddress,
  topicToAddress,
} from "../chains";
import { notifyTransfers } from "../discord/notify";
import {
  erc20Metadata,
  evmBlockNumber,
  evmGetBlock,
  evmGetLogsChunked,
} from "../evm";
import { formatUnits } from "../format";
import { assessEvmToken, assessSolanaMint, nativeRisk } from "../risk";
import {
  solanaMintSymbol,
  solanaSignatures,
  solanaTransaction,
} from "../solana";
import { readStore, updateStore } from "../store";
import { latestCheckpointSavedAt, shouldPersistPoll } from "./poll-persist";
import type {
  Checkpoint,
  EvmChainId,
  TransferEvent,
  Wallet,
} from "../types";

export interface PollResult {
  scannedWallets: number;
  newTransfers: TransferEvent[];
  errors: string[];
}

export async function pollTransfers(deadline = deadlineIn(20_000)): Promise<PollResult> {
  const store = await readStore();
  const enabled = new Set(
    store.chainConfigs.filter((item) => item.enabled).map((item) => item.chainId),
  );
  const newTransfers: TransferEvent[] = [];
  const checkpoints: Checkpoint[] = [];
  const errors: string[] = [];

  const jobs: Array<() => Promise<void>> = [];
  for (const wallet of store.wallets) {
    if (wallet.kind === "solana") {
      if (!enabled.has("solana")) continue;
      jobs.push(async () => {
        if (isExpired(deadline)) {
          errors.push(`${wallet.label} solana: poll budget exhausted`);
          return;
        }
        try {
          const result = await pollSolana(wallet, store.checkpoints);
          newTransfers.push(...result.events);
          if (result.checkpoint) checkpoints.push(result.checkpoint);
        } catch (error) {
          errors.push(`${wallet.label} solana: ${error instanceof Error ? error.message : "poll failed"}`);
        }
      });
      continue;
    }

    for (const chainId of EVM_CHAIN_IDS) {
      if (!enabled.has(chainId)) continue;
      jobs.push(async () => {
        if (isExpired(deadline)) {
          errors.push(`${wallet.label} ${chainId}: poll budget exhausted`);
          return;
        }
        try {
          const result = await pollEvm(wallet, chainId, store.checkpoints, deadline);
          newTransfers.push(...result.events);
          if (result.checkpoint) checkpoints.push(result.checkpoint);
        } catch (error) {
          errors.push(
            `${wallet.label} ${chainId}: ${error instanceof Error ? error.message : "poll failed"}`,
          );
        }
      });
    }
  }

  await mapLimit(jobs, 4, (job) => job());

  if (store.wallets.length === 0) {
    return { scannedWallets: 0, newTransfers: [], errors };
  }

  const seen = new Set(store.transfers.map((item) => item.id));
  const freshTransfers = newTransfers.filter((item) => !seen.has(item.id));
  const missingCheckpoint = checkpoints.some(
    (checkpoint) =>
      !store.checkpoints.some(
        (item) => item.walletId === checkpoint.walletId && item.chainId === checkpoint.chainId,
      ),
  );
  const persist = shouldPersistPoll({
    walletCount: store.wallets.length,
    newTransferCount: freshTransfers.length,
    missingCheckpoint,
    lastCheckpointSavedAt: latestCheckpointSavedAt(store.checkpoints, store.lastScanAt),
  });

  let inserted: TransferEvent[] = [];
  if (persist) {
    const savedAt = new Date().toISOString();
    await updateStore((data) => {
      const existing = new Set(data.transfers.map((item) => item.id));
      inserted = freshTransfers.filter((item) => !existing.has(item.id));
      const nextCheckpoints = [...data.checkpoints];
      for (const checkpoint of checkpoints) {
        const index = nextCheckpoints.findIndex(
          (item) => item.walletId === checkpoint.walletId && item.chainId === checkpoint.chainId,
        );
        const stamped = { ...checkpoint, updatedAt: savedAt };
        if (index >= 0) nextCheckpoints[index] = stamped;
        else nextCheckpoints.push(stamped);
      }
      return {
        ...data,
        transfers: [...inserted, ...data.transfers].slice(0, 200),
        checkpoints: nextCheckpoints,
        lastScanAt: savedAt,
      };
    });
  }

  try {
    await notifyTransfers(inserted);
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Discord notify failed");
  }
  return { scannedWallets: store.wallets.length, newTransfers: inserted, errors };
}

async function pollEvm(
  wallet: Wallet,
  chainId: EvmChainId,
  checkpoints: Checkpoint[],
  deadline?: number,
): Promise<{ events: TransferEvent[]; checkpoint?: Checkpoint }> {
  const latest = await evmBlockNumber(chainId);
  const previous = checkpoints.find(
    (item) => item.walletId === wallet.id && item.chainId === chainId,
  );
  const checkpoint: Checkpoint = {
    walletId: wallet.id,
    chainId,
    blockNumber: latest.toString(),
    updatedAt: new Date().toISOString(),
  };
  if (!previous?.blockNumber) {
    return { events: [], checkpoint };
  }

  const from = BigInt(previous.blockNumber) + 1n;
  if (from > latest) return { events: [], checkpoint };
  const start = latest - from > 1500n ? latest - 1500n : from;
  const events: TransferEvent[] = [];
  const chain = CHAINS[chainId];

  let incoming: Awaited<ReturnType<typeof evmGetLogsChunked>> = [];
  let outgoing: Awaited<ReturnType<typeof evmGetLogsChunked>> = [];
  try {
    incoming = await evmGetLogsChunked(
      chainId,
      start,
      latest,
      [TRANSFER_TOPIC, null, padTopicAddress(wallet.address)],
      undefined,
      { deadline, initialSpan: 500n },
    );
  } catch {
    incoming = [];
  }
  try {
    outgoing = await evmGetLogsChunked(
      chainId,
      start,
      latest,
      [TRANSFER_TOPIC, padTopicAddress(wallet.address)],
      undefined,
      { deadline, initialSpan: 500n },
    );
  } catch {
    outgoing = [];
  }

  for (const log of incoming) {
    events.push(await evmTokenEvent(wallet, chainId, log, "IN"));
  }
  for (const log of outgoing) {
    events.push(await evmTokenEvent(wallet, chainId, log, "OUT"));
  }

  const nativeStart = latest - start > 8n ? latest - 8n : start;
  for (let block = nativeStart; block <= latest; block += 1n) {
    if (isExpired(deadline)) break;
    const full = await evmGetBlock(chainId, block);
    if (!full) continue;
    const timestamp = new Date(Number(BigInt(full.timestamp)) * 1000).toISOString();
    for (const tx of full.transactions ?? []) {
      const value = BigInt(tx.value || "0");
      if (value === 0n) continue;
      const fromAddr = tx.from?.toLowerCase();
      const toAddr = tx.to?.toLowerCase();
      const walletAddr = wallet.address.toLowerCase();
      let direction: "IN" | "OUT" | null = null;
      if (toAddr === walletAddr) direction = "IN";
      if (fromAddr === walletAddr) direction = "OUT";
      if (!direction) continue;
      events.push({
        id: `${chainId}:${tx.hash}:native:${direction}`,
        walletId: wallet.id,
        walletLabel: wallet.label,
        walletAddress: wallet.address,
        chainId,
        chainName: chain.name,
        direction,
        txHash: tx.hash,
        tokenSymbol: chain.nativeSymbol,
        tokenContract: "native",
        amount: formatUnits(value, chain.decimals),
        status: nativeRisk().status,
        explorerUrl: chain.explorerTx(tx.hash),
        timestamp,
        blockOrSlot: block.toString(),
      });
    }
  }

  return { events, checkpoint };
}

async function evmTokenEvent(
  wallet: Wallet,
  chainId: EvmChainId,
  log: { address: string; data: string; transactionHash: string; blockNumber: string; topics: string[] },
  direction: "IN" | "OUT",
): Promise<TransferEvent> {
  const chain = CHAINS[chainId];
  const meta = await erc20Metadata(chainId, log.address);
  const amount = formatUnits(BigInt(log.data || "0x0"), meta.decimals);
  const risk = await assessEvmToken(chainId, log.address);
  return {
    id: `${chainId}:${log.transactionHash}:${log.address}:${direction}:${topicToAddress(log.topics[1] || "0x")}`,
    walletId: wallet.id,
    walletLabel: wallet.label,
    walletAddress: wallet.address,
    chainId,
    chainName: chain.name,
    direction,
    txHash: log.transactionHash,
    tokenSymbol: meta.symbol,
    tokenContract: log.address,
    amount,
    status: risk.status,
    explorerUrl: chain.explorerTx(log.transactionHash),
    timestamp: new Date().toISOString(),
    blockOrSlot: BigInt(log.blockNumber).toString(),
  };
}

async function pollSolana(
  wallet: Wallet,
  checkpoints: Checkpoint[],
): Promise<{ events: TransferEvent[]; checkpoint?: Checkpoint }> {
  const previous = checkpoints.find(
    (item) => item.walletId === wallet.id && item.chainId === "solana",
  );
  const signatures = await solanaSignatures(wallet.address, previous?.signature, 20);
  const checkpoint: Checkpoint = {
    walletId: wallet.id,
    chainId: "solana",
    signature: signatures[0]?.signature ?? previous?.signature,
    updatedAt: new Date().toISOString(),
  };
  if (!previous?.signature) {
    return { events: [], checkpoint };
  }

  const events: TransferEvent[] = [];
  for (const item of [...signatures].reverse()) {
    const tx = await solanaTransaction(item.signature);
    if (!tx?.meta) continue;
    const keys = tx.transaction.message.accountKeys.map((key) =>
      typeof key === "string" ? key : key.pubkey,
    );
    const index = keys.findIndex((key) => key === wallet.address);
    if (index >= 0) {
      const delta = BigInt(tx.meta.postBalances[index] ?? 0) - BigInt(tx.meta.preBalances[index] ?? 0);
      if (delta !== 0n) {
        events.push({
          id: `solana:${item.signature}:native:${delta > 0n ? "IN" : "OUT"}`,
          walletId: wallet.id,
          walletLabel: wallet.label,
          walletAddress: wallet.address,
          chainId: "solana",
          chainName: "Solana",
          direction: delta > 0n ? "IN" : "OUT",
          txHash: item.signature,
          tokenSymbol: "SOL",
          tokenContract: "native",
          amount: formatUnits(delta < 0n ? -delta : delta, 9),
          status: "VERIFIED",
          explorerUrl: CHAINS.solana.explorerTx(item.signature),
          timestamp: tx.blockTime
            ? new Date(tx.blockTime * 1000).toISOString()
            : new Date().toISOString(),
          blockOrSlot: String(tx.slot),
        });
      }
    }

    const pre = new Map(
      (tx.meta.preTokenBalances ?? [])
        .filter((balance) => balance.owner === wallet.address)
        .map((balance) => [balance.mint, balance]),
    );
    const post = new Map(
      (tx.meta.postTokenBalances ?? [])
        .filter((balance) => balance.owner === wallet.address)
        .map((balance) => [balance.mint, balance]),
    );
    const mints = new Set([...pre.keys(), ...post.keys()]);
    for (const mint of mints) {
      const before = BigInt(pre.get(mint)?.uiTokenAmount.amount ?? "0");
      const after = BigInt(post.get(mint)?.uiTokenAmount.amount ?? "0");
      const delta = after - before;
      if (delta === 0n) continue;
      const decimals =
        post.get(mint)?.uiTokenAmount.decimals ??
        pre.get(mint)?.uiTokenAmount.decimals ??
        0;
      const meta = await solanaMintSymbol(mint);
      const risk = await assessSolanaMint(mint);
      events.push({
        id: `solana:${item.signature}:${mint}:${delta > 0n ? "IN" : "OUT"}`,
        walletId: wallet.id,
        walletLabel: wallet.label,
        walletAddress: wallet.address,
        chainId: "solana",
        chainName: "Solana",
        direction: delta > 0n ? "IN" : "OUT",
        txHash: item.signature,
        tokenSymbol: meta.symbol,
        tokenContract: mint,
        amount: formatUnits(delta < 0n ? -delta : delta, decimals),
        status: risk.status,
        explorerUrl: CHAINS.solana.explorerTx(item.signature),
        timestamp: tx.blockTime
          ? new Date(tx.blockTime * 1000).toISOString()
          : new Date().toISOString(),
        blockOrSlot: String(tx.slot),
      });
    }
  }

  return { events, checkpoint };
}

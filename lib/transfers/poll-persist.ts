export const CHECKPOINT_SAVE_INTERVAL_MS = 15 * 60 * 1000;

export function shouldPersistPoll(input: {
  walletCount: number;
  newTransferCount: number;
  missingCheckpoint: boolean;
  lastCheckpointSavedAt: string | null;
  now?: number;
}): boolean {
  if (input.walletCount <= 0) return false;
  if (input.newTransferCount > 0 || input.missingCheckpoint) return true;
  if (!input.lastCheckpointSavedAt) return true;
  const savedAt = Date.parse(input.lastCheckpointSavedAt);
  if (Number.isNaN(savedAt)) return true;
  return (input.now ?? Date.now()) - savedAt >= CHECKPOINT_SAVE_INTERVAL_MS;
}

export function latestCheckpointSavedAt(
  checkpoints: { updatedAt?: string }[],
  lastScanAt: string | null,
): string | null {
  const stamps = [
    lastScanAt,
    ...checkpoints.map((checkpoint) => checkpoint.updatedAt ?? null),
  ].filter((value): value is string => Boolean(value));
  if (stamps.length === 0) return null;
  return stamps.sort().at(-1) ?? null;
}

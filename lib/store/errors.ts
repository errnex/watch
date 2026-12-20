export const REDIS_QUOTA_MESSAGE =
  "Upstash Redis free plan limit reached. Wallet data cannot be read or saved until the monthly command quota resets or the database plan is upgraded.";

export function isRedisQuotaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /fixed plan limits|free plan limit|max requests limit|quota|rate.?limit|command limit|ERR max daily/i.test(
    message,
  );
}

export function friendlyStoreError(error: unknown, fallback = "Could not access the wallet store."): string {
  if (isRedisQuotaError(error)) return REDIS_QUOTA_MESSAGE;
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

export function storeErrorStatus(error: unknown, fallbackStatus = 500): number {
  return isRedisQuotaError(error) ? 503 : fallbackStatus;
}

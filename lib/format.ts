export function formatUnits(raw: string | bigint, decimals: number): string {
  const negative = typeof raw === "string" ? raw.startsWith("-") : raw < 0n;
  const value = typeof raw === "bigint" ? (raw < 0n ? -raw : raw) : BigInt(raw.replace("-", "") || "0");
  const base = 10n ** BigInt(decimals);
  const whole = value / base;
  const fraction = value % base;
  if (fraction === 0n) return `${negative ? "-" : ""}${whole.toString()}`;
  const frac = fraction.toString().padStart(decimals, "0").replace(/0+$/, "");
  const trimmed = whole === 0n ? frac.slice(0, Math.max(8, frac.search(/[1-9]/) + 4)) : frac.slice(0, 8);
  return `${negative ? "-" : ""}${whole.toString()}.${trimmed || "0"}`;
}

export function hexToBigInt(value: string | null | undefined): bigint {
  if (!value) return 0n;
  return BigInt(value);
}

export function isUnlimitedAllowance(raw: string): boolean {
  try {
    const value = BigInt(raw);
    return value >= 2n ** 255n;
  } catch {
    return false;
  }
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

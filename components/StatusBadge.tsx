import type { RiskSeverity, TokenStatus } from "@/lib/types";

export function TokenBadge({ status }: { status: TokenStatus }) {
  const styles =
    status === "VERIFIED"
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : status === "SUSPICIOUS / SCAM"
        ? "bg-red-500/15 text-red-300 border-red-500/30"
        : "bg-slate-500/15 text-slate-300 border-slate-500/30";
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold tracking-wide ${styles}`}>
      {status}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: RiskSeverity }) {
  const styles =
    severity === "HIGH"
      ? "bg-red-500/15 text-red-300 border-red-500/30"
      : severity === "MEDIUM"
        ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
        : "bg-sky-500/15 text-sky-300 border-sky-500/30";
  return (
    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${styles}`}>
      {severity}
    </span>
  );
}

export function HealthBadge({ status }: { status: string }) {
  const styles =
    status === "healthy"
      ? "bg-emerald-500/15 text-emerald-300"
      : status === "degraded"
        ? "bg-amber-500/15 text-amber-300"
        : "bg-red-500/15 text-red-300";
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${styles}`}>
      {status}
    </span>
  );
}

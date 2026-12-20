"use client";

import { useEffect, useState } from "react";
import { TokenBadge } from "@/components/StatusBadge";
import { shortAddress } from "@/lib/chains";
import { readApiJson } from "@/lib/api-client";
import { formatTimestamp } from "@/lib/format";
import type { TransferEvent } from "@/lib/types";

export default function ActivityPage() {
  const [transfers, setTransfers] = useState<TransferEvent[]>([]);
  const [lastScanAt, setLastScanAt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch("/api/activity");
        const data = await readApiJson<{ transfers?: TransferEvent[]; lastScanAt?: string | null }>(
          response,
        );
        if (cancelled) return;
        setTransfers(data.transfers ?? []);
        setLastScanAt(data.lastScanAt ?? null);
      } catch {
        if (!cancelled) setTransfers([]);
      }
    }
    void load();
    const timer = setInterval(() => void load(), 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Live transfers feed</h2>
        <p className="text-sm text-[#8aa0b5]">
          Incoming and outgoing native, ERC-20, and SPL transfers, including unverified tokens.
          {lastScanAt ? ` Last poll: ${formatTimestamp(lastScanAt)}.` : ""}
        </p>
      </div>
      <div className="overflow-hidden rounded-2xl border border-[#1c2836] bg-[#0e1520]">
        {transfers.length === 0 ? (
          <p className="px-5 py-8 text-sm text-[#8aa0b5]">
            No transfers recorded yet. Run Scan Now or wait for the poller to checkpoint new blocks.
          </p>
        ) : (
          <div className="divide-y divide-[#1c2836]">
            {transfers.map((event) => (
              <article key={event.id} className="grid gap-2 px-5 py-4 md:grid-cols-[80px_1fr_auto]">
                <span
                  className={`h-fit rounded-full px-2 py-1 text-center text-xs font-semibold ${
                    event.direction === "IN"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {event.direction}
                </span>
                <div>
                  <p className="font-medium">
                    {event.amount} {event.tokenSymbol} · {event.chainName}
                  </p>
                  <p className="text-sm text-[#8aa0b5]">
                    {event.walletLabel} ({shortAddress(event.walletAddress, 5)}) ·{" "}
                    {shortAddress(event.tokenContract, 6)}
                  </p>
                  <div className="mt-2">
                    <TokenBadge status={event.status} />
                  </div>
                </div>
                <div className="text-right text-xs text-[#8aa0b5]">
                  <a href={event.explorerUrl} target="_blank" rel="noreferrer" className="text-[#3ee0b0]">
                    Explorer
                  </a>
                  <div>{formatTimestamp(event.timestamp)}</div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

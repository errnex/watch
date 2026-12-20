"use client";

import { useEffect, useState } from "react";
import { SeverityBadge } from "@/components/StatusBadge";
import { readApiJson } from "@/lib/api-client";
import { shortAddress } from "@/lib/chains";
import type { ApprovalRecord } from "@/lib/types";

export default function ApprovalsPage() {
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load(refresh = false) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/approvals${refresh ? "?refresh=1" : ""}`);
      const data = await readApiJson<{ approvals?: ApprovalRecord[] }>(response);
      setApprovals(data.approvals ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load approvals");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const cached = await fetch("/api/approvals");
        const cachedData = await readApiJson<{ approvals?: ApprovalRecord[] }>(cached);
        if (!cancelled && (cachedData.approvals?.length ?? 0) > 0) {
          setApprovals(cachedData.approvals ?? []);
          setLoading(false);
        }
        const fresh = await fetch("/api/approvals?refresh=1");
        const freshData = await readApiJson<{ approvals?: ApprovalRecord[] }>(fresh);
        if (!cancelled) setApprovals(freshData.approvals ?? []);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load approvals");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Approvals & revoke advisor</h2>
          <p className="text-sm text-[#8aa0b5]">
            Only on-chain contract approvals and SPL delegates are visible. Browser dApp “Connect” state lives in the extension, not on-chain.
          </p>
        </div>
        <button
          onClick={() => load(true)}
          className="rounded-lg bg-[#1a2636] px-3 py-2 text-sm"
        >
          Rescan approvals
        </button>
      </div>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      <div className="overflow-hidden rounded-2xl border border-[#1c2836] bg-[#0e1520]">
        {loading ? (
          <p className="px-5 py-8 text-sm text-[#8aa0b5]">Scanning approvals…</p>
        ) : approvals.length === 0 ? (
          <p className="px-5 py-8 text-sm text-[#8aa0b5]">
            No active on-chain approvals found in the scanned window.
          </p>
        ) : (
          <div className="divide-y divide-[#1c2836]">
            {approvals.map((approval) => (
              <article key={approval.id} className="grid gap-3 px-5 py-4 md:grid-cols-[1fr_auto]">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={approval.severity} />
                    <span className="text-sm font-medium">
                      {approval.walletLabel} · {approval.chainName} · {approval.tokenSymbol}
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-xs text-[#8aa0b5]">
                    Token {shortAddress(approval.tokenAddress, 6)} → spender{" "}
                    {shortAddress(approval.spenderOrDelegate, 6)}
                  </p>
                  <p className="mt-2 text-sm text-[#c5d4e4]">{approval.reasons.join(" · ")}</p>
                  <p className="mt-1 text-xs text-[#8aa0b5]">{approval.revokeHint}</p>
                </div>
                <a
                  href={approval.revokeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="h-fit rounded-lg bg-[#3ee0b0] px-3 py-2 text-center text-sm font-semibold text-[#062019]"
                >
                  Revoke
                </a>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

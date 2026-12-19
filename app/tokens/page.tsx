"use client";

import { useEffect, useState } from "react";
import { TokenBadge } from "@/components/StatusBadge";
import { CHAINS, shortAddress } from "@/lib/chains";
import type { TokenHolding } from "@/lib/types";

type Filter = "all" | "verified" | "suspicious";

export default function TokensPage() {
  const [tokens, setTokens] = useState<TokenHolding[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  async function load(nextFilter = filter, refresh = false) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        `/api/tokens?filter=${nextFilter}${refresh ? "&refresh=1" : ""}`,
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load tokens");
      setTokens(data.tokens ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load tokens");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const cached = await fetch("/api/tokens?filter=all");
        const cachedData = await cached.json();
        if (!cancelled && (cachedData.tokens?.length ?? 0) > 0) {
          setTokens(cachedData.tokens);
          setLoading(false);
        }
        if (!cancelled) setRefreshing(true);
        const fresh = await fetch("/api/tokens?filter=all&refresh=1");
        const freshData = await fresh.json();
        if (!fresh.ok) throw new Error(freshData.error || "Could not refresh tokens");
        if (!cancelled) setTokens(freshData.tokens ?? []);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load tokens");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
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
          <h2 className="text-lg font-semibold">All tokens</h2>
          <p className="text-sm text-[#8aa0b5]">
            Native coins, ERC-20, SPL, and Token-2022 balances. Unverified, spam, and scam tokens stay visible.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["all", "All"],
              ["verified", "Verified"],
              ["suspicious", "Suspicious/Scam"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              onClick={() => {
                setFilter(value);
                void load(value);
              }}
              className={`rounded-full px-3 py-1.5 text-sm ${
                filter === value ? "bg-[#3ee0b0] text-[#062019]" : "bg-[#121b28]"
              }`}
            >
              {label}
            </button>
          ))}
          <button
            onClick={() => load(filter, true)}
            className="rounded-full bg-[#1a2636] px-3 py-1.5 text-sm"
          >
            Refresh
          </button>
        </div>
      </div>
      {refreshing ? (
        <p className="text-sm text-[#8aa0b5]">Refreshing holdings across enabled chains…</p>
      ) : null}
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      <div className="overflow-hidden rounded-2xl border border-[#1c2836] bg-[#0e1520]">
        {loading ? (
          <p className="px-5 py-8 text-sm text-[#8aa0b5]">Loading token holdings…</p>
        ) : tokens.length === 0 ? (
          <p className="px-5 py-8 text-sm text-[#8aa0b5]">No tokens found for the current filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[#121b28] text-[#8aa0b5]">
                <tr>
                  <th className="px-4 py-3 font-medium">Wallet</th>
                  <th className="px-4 py-3 font-medium">Chain</th>
                  <th className="px-4 py-3 font-medium">Token</th>
                  <th className="px-4 py-3 font-medium">Balance</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Risk notes</th>
                </tr>
              </thead>
              <tbody>
                {tokens.map((token) => (
                  <tr key={token.id} className="border-t border-[#1c2836] align-top">
                    <td className="px-4 py-3">
                      <div>{token.walletLabel}</div>
                      <div className="font-mono text-xs text-[#8aa0b5]">
                        {shortAddress(token.walletAddress, 5)}
                      </div>
                    </td>
                    <td className="px-4 py-3">{token.chainName}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium">
                        {token.symbol} · {token.name}
                      </div>
                      <a
                        className="font-mono text-xs text-[#3ee0b0]"
                        href={
                          token.contractOrMint === "native"
                            ? CHAINS[token.chainId].explorerAddress(token.walletAddress)
                            : CHAINS[token.chainId].explorerToken(token.contractOrMint)
                        }
                        target="_blank"
                        rel="noreferrer"
                      >
                        {token.contractOrMint === "native"
                          ? "native"
                          : shortAddress(token.contractOrMint, 6)}
                      </a>
                    </td>
                    <td className="px-4 py-3 font-mono">{token.formattedBalance}</td>
                    <td className="px-4 py-3">
                      <TokenBadge status={token.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-[#8aa0b5]">
                      {token.riskNotes.join(" · ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { FormEvent, useEffect, useState } from "react";
import { readApiJson } from "@/lib/api-client";
import type { Wallet } from "@/lib/types";

export default function WalletsPage() {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [address, setAddress] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const [backend, setBackend] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editAddress, setEditAddress] = useState("");

  async function load() {
    const response = await fetch("/api/wallets");
    const data = await readApiJson<{ wallets?: Wallet[]; backend?: string }>(response);
    setWallets(data.wallets ?? []);
    setBackend(data.backend ?? "");
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/wallets")
      .then((response) => readApiJson<{ wallets?: Wallet[]; backend?: string }>(response))
      .then((data) => {
        if (cancelled) return;
        setWallets(data.wallets ?? []);
        setBackend(data.backend ?? "");
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load wallets");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onAdd(event: FormEvent) {
    event.preventDefault();
    setError("");
    const response = await fetch("/api/wallets", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ address, label }),
    });
    try {
      await readApiJson(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add wallet");
      return;
    }
    setAddress("");
    setLabel("");
    await load();
  }

  async function onSave(id: string) {
    const response = await fetch(`/api/wallets/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ label: editLabel, address: editAddress }),
    });
    try {
      await readApiJson(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update wallet");
      return;
    }
    setEditing(null);
    await load();
  }

  async function onRemove(id: string) {
    await fetch(`/api/wallets/${id}`, { method: "DELETE" });
    await load();
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#1c2836] bg-[#0e1520] p-5">
        <h2 className="text-lg font-semibold">Add a watch-only wallet</h2>
        <p className="mt-1 text-sm text-[#8aa0b5]">
          Paste a public EVM `0x` address or a Solana base58 address. The app auto-detects the chain family and validates format/checksum.
        </p>
        <form onSubmit={onAdd} className="mt-4 grid gap-3 md:grid-cols-[1fr_220px_auto]">
          <input
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="0x… or Solana address"
            className="rounded-lg border border-[#1c2836] bg-[#070b10] px-3 py-2"
          />
          <input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Label (optional)"
            className="rounded-lg border border-[#1c2836] bg-[#070b10] px-3 py-2"
          />
          <button className="rounded-lg bg-[#3ee0b0] px-4 py-2 font-semibold text-[#062019]">
            Add wallet
          </button>
        </form>
        {error ? <p className="mt-3 text-sm text-red-300">{error}</p> : null}
        <p className="mt-3 text-xs text-[#8aa0b5]">
          Shared store:{" "}
          {backend === "redis"
            ? "Upstash Redis / Vercel KV"
            : backend === "json"
              ? "local JSON (.data/store.json)"
              : error
                ? "unavailable"
                : "checking…"}
        </p>
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#1c2836] bg-[#0e1520]">
        <div className="border-b border-[#1c2836] px-5 py-4">
          <h2 className="text-lg font-semibold">Tracked wallets</h2>
        </div>
        {wallets.length === 0 ? (
          <p className="px-5 py-8 text-sm text-[#8aa0b5]">No wallets yet. Add a public address to start watching.</p>
        ) : (
          <div className="divide-y divide-[#1c2836]">
            {wallets.map((wallet) => (
              <article key={wallet.id} className="grid gap-3 px-5 py-4 md:grid-cols-[1fr_auto] md:items-center">
                <div className="space-y-2">
                  {editing === wallet.id ? (
                    <>
                      <input
                        value={editLabel}
                        onChange={(event) => setEditLabel(event.target.value)}
                        className="w-full rounded border border-[#1c2836] bg-[#070b10] px-3 py-2"
                      />
                      <input
                        value={editAddress}
                        onChange={(event) => setEditAddress(event.target.value)}
                        className="w-full rounded border border-[#1c2836] bg-[#070b10] px-3 py-2 font-mono text-xs"
                      />
                    </>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{wallet.label}</span>
                        <span className="text-xs uppercase text-[#3ee0b0]">{wallet.kind}</span>
                      </div>
                      <p className="break-all font-mono text-xs text-[#8aa0b5]">{wallet.address}</p>
                    </>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {editing === wallet.id ? (
                    <>
                      <button
                        onClick={() => onSave(wallet.id)}
                        className="rounded bg-[#3ee0b0] px-3 py-1.5 text-xs font-semibold text-[#062019]"
                      >
                        Save
                      </button>
                      <button
                        onClick={() => setEditing(null)}
                        className="rounded bg-[#1a2636] px-3 py-1.5 text-xs"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => {
                        setEditing(wallet.id);
                        setEditLabel(wallet.label);
                        setEditAddress(wallet.address);
                      }}
                      className="rounded bg-[#1a2636] px-3 py-1.5 text-xs"
                    >
                      Edit
                    </button>
                  )}
                  <button
                    onClick={() => onRemove(wallet.id)}
                    className="rounded bg-red-500/20 px-3 py-1.5 text-xs text-red-200"
                  >
                    Remove
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

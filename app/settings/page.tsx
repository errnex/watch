"use client";

import { FormEvent, useEffect, useState } from "react";
import { HealthBadge } from "@/components/StatusBadge";
import { readApiJson } from "@/lib/api-client";
import type { ChainId, RpcEndpointHealth } from "@/lib/types";

interface ChainRpcView {
  chainId: ChainId;
  name: string;
  enabled: boolean;
  customRpcs: string[];
  endpoints: RpcEndpointHealth[];
}

export default function SettingsPage() {
  const [chains, setChains] = useState<ChainRpcView[]>([]);
  const [customUrl, setCustomUrl] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");

  async function load() {
    const response = await fetch("/api/rpc");
    const data = await readApiJson<{ chains?: ChainRpcView[] }>(response);
    setChains(data.chains ?? []);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/rpc")
      .then((response) => readApiJson<{ chains?: ChainRpcView[] }>(response))
      .then((data) => {
        if (!cancelled) setChains(data.chains ?? []);
      })
      .catch((err: unknown) => {
        if (!cancelled) setMessage(err instanceof Error ? err.message : "Could not load RPC health");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function post(body: Record<string, unknown>) {
    setMessage("");
    const response = await fetch("/api/rpc", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    try {
      await readApiJson(response);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Request failed");
      return;
    }
    await load();
  }

  async function onAdd(event: FormEvent, chainId: ChainId) {
    event.preventDefault();
    await post({ action: "add-rpc", chainId, url: customUrl[chainId] });
    setCustomUrl((current) => ({ ...current, [chainId]: "" }));
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#1c2836] bg-[#0e1520] p-5">
        <h2 className="text-lg font-semibold">RPC failover health</h2>
        <p className="mt-1 text-sm text-[#8aa0b5]">
          Each chain uses a free public RPC pool with timeout protection, automatic rotation, and cooldowns after 429/5xx, timeouts, or JSON-RPC errors.
        </p>
        {message ? <p className="mt-3 text-sm text-red-300">{message}</p> : null}
      </section>

      {chains.map((chain) => (
        <section key={chain.chainId} className="rounded-2xl border border-[#1c2836] bg-[#0e1520] p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="font-semibold">{chain.name}</h3>
              <p className="text-xs text-[#8aa0b5]">{chain.enabled ? "Enabled" : "Disabled"}</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => post({ action: "toggle", chainId: chain.chainId, enabled: !chain.enabled })}
                className="rounded-lg bg-[#1a2636] px-3 py-2 text-sm"
              >
                {chain.enabled ? "Disable chain" : "Enable chain"}
              </button>
              <button
                onClick={() => post({ action: "health", chainId: chain.chainId })}
                className="rounded-lg bg-[#3ee0b0] px-3 py-2 text-sm font-semibold text-[#062019]"
              >
                Live health check
              </button>
            </div>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-[#8aa0b5]">
                <tr>
                  <th className="py-2 font-medium">Endpoint</th>
                  <th className="py-2 font-medium">Status</th>
                  <th className="py-2 font-medium">Latency</th>
                  <th className="py-2 font-medium">Last error</th>
                </tr>
              </thead>
              <tbody>
                {chain.endpoints.map((endpoint, index) => (
                  <tr key={endpoint.url} className="border-t border-[#1c2836] align-top">
                    <td className="py-2 pr-3 font-mono text-xs">
                      {index === 0 ? "Active · " : "Fallback · "}
                      {endpoint.url}
                      {endpoint.custom ? " · custom" : ""}
                    </td>
                    <td className="py-2 pr-3">
                      <HealthBadge status={endpoint.status} />
                    </td>
                    <td className="py-2 pr-3">{endpoint.latencyMs != null ? `${endpoint.latencyMs} ms` : "—"}</td>
                    <td className="py-2 text-xs text-[#8aa0b5]">{endpoint.lastError || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form onSubmit={(event) => onAdd(event, chain.chainId)} className="mt-4 flex flex-col gap-2 md:flex-row">
            <input
              value={customUrl[chain.chainId] ?? ""}
              onChange={(event) =>
                setCustomUrl((current) => ({ ...current, [chain.chainId]: event.target.value }))
              }
              placeholder="https://custom-rpc.example"
              className="flex-1 rounded-lg border border-[#1c2836] bg-[#070b10] px-3 py-2 text-sm"
            />
            <button className="rounded-lg bg-[#1a2636] px-3 py-2 text-sm">Add custom RPC</button>
          </form>
        </section>
      ))}

      <section className="rounded-2xl border border-[#1c2836] bg-[#0e1520] p-5">
        <h2 className="text-lg font-semibold">Discord setup</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-[#c5d4e4]">
          <li>Create a Discord application and copy the public key into `DISCORD_PUBLIC_KEY`.</li>
          <li>Set the Interactions Endpoint URL to `https://YOUR-APP.vercel.app/api/discord/interactions`.</li>
          <li>Run `npm run discord:register` with `DISCORD_APPLICATION_ID` and `DISCORD_BOT_TOKEN`.</li>
          <li>Add `DISCORD_WEBHOOK_URL` or `DISCORD_CHANNEL_ID` so transfer alerts can post rich embeds.</li>
          <li>Slash commands `/wallets`, `/add`, `/remove`, `/balances`, `/approvals`, and `/rpc` share the same store as this dashboard.</li>
        </ol>
      </section>
    </div>
  );
}

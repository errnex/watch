"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { readApiJson } from "@/lib/api-client";

const NAV = [
  { href: "/", label: "Wallets" },
  { href: "/tokens", label: "All Tokens" },
  { href: "/approvals", label: "Approvals" },
  { href: "/activity", label: "Activity" },
  { href: "/settings", label: "RPC & Discord" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);

  async function scanNow() {
    setScanning(true);
    setMessage("");
    setMessageError(false);
    try {
      const response = await fetch("/api/scan", { method: "POST" });
      const data = await readApiJson<{
        tokens: number;
        approvals: number;
        newTransfers: number;
        errors?: string[];
      }>(response);
      const suffix =
        data.errors && data.errors.length > 0 ? ` ${data.errors.length} chain warning(s).` : "";
      const tokenLabel = data.tokens === 1 ? "token" : "tokens";
      const approvalLabel = data.approvals === 1 ? "approval" : "approvals";
      const transferLabel = data.newTransfers === 1 ? "new transfer" : "new transfers";
      setMessage(
        `Scan complete: ${data.tokens} ${tokenLabel}, ${data.approvals} ${approvalLabel}, ${data.newTransfers} ${transferLabel}.${suffix}`,
      );
    } catch (error) {
      setMessageError(true);
      setMessage(error instanceof Error ? error.message : "Scan failed");
    } finally {
      setScanning(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#070b10] text-[#e8eef6]">
      <header className="border-b border-[#1c2836] bg-[#0b121b]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-[#3ee0b0]">Watch-only</p>
            <h1 className="text-xl font-semibold">Wallet Security Dashboard</h1>
            <p className="text-sm text-[#8aa0b5]">
              Public addresses only. No seed phrases, private keys, or login.
            </p>
          </div>
          <button
            onClick={scanNow}
            disabled={scanning}
            className="rounded-lg bg-[#3ee0b0] px-4 py-2 text-sm font-semibold text-[#062019] disabled:opacity-60"
          >
            {scanning ? "Scanning…" : "Scan Now"}
          </button>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 pb-3">
          {NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-full px-3 py-1.5 text-sm ${
                  active
                    ? "bg-[#3ee0b0] text-[#062019]"
                    : "bg-[#121b28] text-[#c5d4e4] hover:bg-[#1a2636]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>
      {message ? (
        <div className={`mx-auto max-w-7xl px-4 pt-4 text-sm ${messageError ? "text-red-300" : "text-[#3ee0b0]"}`}>
          {message}
        </div>
      ) : null}
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}

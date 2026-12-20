import { fetchJson } from "./http";
import type { TokenStatus } from "./types";

export interface TokenRisk {
  status: TokenStatus;
  notes: string[];
}

const GOPLUS_CHAIN: Record<string, string> = {
  ethereum: "1",
  bsc: "56",
  polygon: "137",
  arbitrum: "42161",
  optimism: "10",
  base: "8453",
  avalanche: "43114",
};

const KNOWN_VERIFIED = new Set(
  [
    "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
    "0xdac17f958d2ee523a2206206994597c13d831ec7",
    "0x6b175474e89094c44da98b954eedeac495271d0f",
    "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
    "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599",
    "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    "0x4200000000000000000000000000000000000006",
    "0xaf88d065e77c8cc2239327c5edb3a432268e5831",
    "0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9",
    "0x0b2c639c533813f4aa9d7837caf62653d097ff85",
    "0x55d398326f99059ff775485246999027b3197955",
    "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
    "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c",
    "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
    "0xc2132d05d31c914a87c6611c10748aeb04b58e8f",
    "0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e",
    "0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c7",
    "epjfwdd5aufqssqem2qn1xzybapC8G4wEGGkZwyTDt1v".toLowerCase(),
    "es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB".toLowerCase(),
    "so11111111111111111111111111111111111111112",
  ].map((item) => item.toLowerCase()),
);

export function nativeRisk(): TokenRisk {
  return { status: "VERIFIED", notes: ["Native chain asset"] };
}

export async function assessEvmToken(
  chainId: string,
  contract: string,
): Promise<TokenRisk> {
  const notes: string[] = [];
  const lower = contract.toLowerCase();
  if (KNOWN_VERIFIED.has(lower)) {
    notes.push("Listed as a widely used verified asset");
  }

  const goplusId = GOPLUS_CHAIN[chainId];
  if (goplusId) {
    try {
      const payload = await fetchJson<{
        result?: Record<string, Record<string, string>>;
      }>(
        `https://api.gopluslabs.io/api/v1/token_security/${goplusId}?contract_addresses=${contract}`,
        {},
        7000,
      );
      const info = payload.result?.[lower];
      if (info) {
        if (info.is_honeypot === "1") notes.push("GoPlus: honeypot");
        if (info.is_mintable === "1") notes.push("GoPlus: mintable");
        if (info.hidden_owner === "1") notes.push("GoPlus: hidden owner");
        if (info.can_take_back_ownership === "1") {
          notes.push("GoPlus: ownership can be reclaimed");
        }
        if (info.is_blacklisted === "1") notes.push("GoPlus: blacklist function");
        if (info.slippage_modifiable === "1") notes.push("GoPlus: tax can be changed");
        if (Number(info.sell_tax || 0) >= 0.1) {
          notes.push(`GoPlus: sell tax ${Math.round(Number(info.sell_tax) * 100)}%`);
        }
        if (info.is_open_source === "0") notes.push("GoPlus: source not verified");
        if (info.trust_list === "1") notes.push("GoPlus: trust list");
      }
    } catch {
      notes.push("GoPlus token check unavailable");
    }
  }

  return classifyTokenRisk(notes, KNOWN_VERIFIED.has(lower));
}

export async function assessSolanaMint(mint: string): Promise<TokenRisk> {
  const notes: string[] = [];
  const verified = KNOWN_VERIFIED.has(mint.toLowerCase());
  if (verified) notes.push("Listed as a widely used verified asset");

  try {
    const jup = await fetchJson<
      { id: string; tags?: string[]; organicScoreLabel?: string }[]
    >(`https://lite-api.jup.ag/tokens/v2/search?query=${mint}`, {}, 6000);
    const match = jup.find((item) => item.id === mint);
    if (match?.tags?.includes("verified") || match?.tags?.includes("strict")) {
      notes.push("Jupiter verified list");
    }
  } catch {
    // optional
  }

  try {
    const report = await fetchJson<{
      risks?: { name: string; level?: string; description?: string }[];
      score_normalised?: number;
      mintAuthority?: string | null;
      freezeAuthority?: string | null;
    }>(`https://api.rugcheck.xyz/v1/tokens/${mint}/report/summary`, {}, 7000);
    if (report.mintAuthority) notes.push("RugCheck: mint authority still set");
    if (report.freezeAuthority) notes.push("RugCheck: freeze authority still set");
    for (const risk of report.risks ?? []) {
      notes.push(`RugCheck: ${risk.name}${risk.level ? ` (${risk.level})` : ""}`);
    }
    if ((report.score_normalised ?? 0) >= 60) {
      notes.push(`RugCheck score ${report.score_normalised}`);
    }
  } catch {
    notes.push("RugCheck unavailable");
  }

  const jupiterVerified = notes.some((note) => note.includes("Jupiter verified"));
  return classifyTokenRisk(notes, verified || jupiterVerified);
}

export async function assessSpender(
  chainId: string,
  spender: string,
): Promise<{ malicious: boolean; notes: string[] }> {
  const notes: string[] = [];
  const goplusId = GOPLUS_CHAIN[chainId];
  if (!goplusId) return { malicious: false, notes };
  try {
    const payload = await fetchJson<{ result?: Record<string, string> }>(
        `https://api.gopluslabs.io/api/v1/approval_security/${goplusId}?contract_addresses=${spender}`,
      {},
      3500,
    );
    const info = payload.result ?? {};
    if (info.trust_list === "1") notes.push("GoPlus: trusted spender");
    if (info.is_open_source === "0") notes.push("Spender source is not verified");
    if (info.is_contract === "0") notes.push("Spender is an EOA, not a contract");
  } catch {
    notes.push("GoPlus approval check unavailable");
  }

  try {
    const payload = await fetchJson<{ result?: Record<string, string> }>(
        `https://api.gopluslabs.io/api/v1/address_security/${spender}?chain_id=${goplusId}`,
      {},
      3500,
    );
    const info = payload.result ?? {};
    const flags = [
      "cybercrime",
      "money_laundering",
      "financial_crime",
      "darkweb_transactions",
      "phishing_activities",
      "stealing_attack",
      "blacklist_doubt",
      "honeypot_related_address",
    ];
    for (const flag of flags) {
      if (info[flag] === "1") notes.push(`GoPlus address flag: ${flag.replaceAll("_", " ")}`);
    }
  } catch {
    // optional
  }

  const malicious = notes.some(
    (note) =>
      note.includes("phishing") ||
      note.includes("stealing") ||
      note.includes("cybercrime") ||
      note.includes("honeypot"),
  );
  return { malicious, notes };
}

export function classifyTokenRisk(notes: string[], verifiedHint: boolean): TokenRisk {
  const scam = notes.some((note) =>
    /honeypot|phishing|malicious|rugged|freeze authority|score 6|score 7|score 8|score 9|sell tax/i.test(
      note,
    ),
  );
  if (scam) return { status: "SUSPICIOUS / SCAM", notes };
  const verifiedNote = notes.some((note) =>
    /trust list|jupiter verified|listed as a widely used verified/i.test(note),
  );
  if (verifiedHint || verifiedNote) {
    return { status: "VERIFIED", notes };
  }
  return { status: "UNVERIFIED", notes: notes.length ? notes : ["No verification signal"] };
}

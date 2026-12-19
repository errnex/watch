import { readStore } from "@/lib/store";
import { scanAllTokens } from "@/lib/tokens/scan";
import type { TokenStatus } from "@/lib/types";

export const maxDuration = 120;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const refresh = url.searchParams.get("refresh") === "1";
  const filter = (url.searchParams.get("filter") || "all").toLowerCase();
  const store = await readStore();
  const tokens = refresh || store.tokens.length === 0 ? await scanAllTokens() : store.tokens;
  const filtered = tokens.filter((token) => {
    if (filter === "verified") return token.status === "VERIFIED";
    if (filter === "suspicious") return token.status === "SUSPICIOUS / SCAM";
    return true;
  });
  return Response.json({
    tokens: filtered,
    counts: countByStatus(tokens.map((token) => token.status)),
    lastScanAt: (await readStore()).lastScanAt,
  });
}

function countByStatus(statuses: TokenStatus[]) {
  return {
    all: statuses.length,
    verified: statuses.filter((status) => status === "VERIFIED").length,
    suspicious: statuses.filter((status) => status === "SUSPICIOUS / SCAM").length,
  };
}

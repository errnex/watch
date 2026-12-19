import { BLOCKSCOUT_BASE } from "../chains";
import { fetchJson } from "../http";
import type { EvmChainId } from "../types";

export interface IndexedToken {
  contract: string;
  symbol: string;
  name: string;
  decimals: number;
  rawBalance: string;
}

export async function fetchIndexedEvmTokens(
  chainId: EvmChainId,
  address: string,
): Promise<IndexedToken[]> {
  const results: IndexedToken[] = [];
  const seen = new Set<string>();

  const add = (token: IndexedToken) => {
    const key = token.contract.toLowerCase();
    if (!token.contract || seen.has(key)) return;
    if (token.rawBalance === "0") return;
    seen.add(key);
    results.push(token);
  };

  if (chainId === "ethereum") {
    try {
      const payload = await fetchJson<{
        tokens?: {
          tokenInfo: {
            address: string;
            symbol?: string;
            name?: string;
            decimals?: string | number;
          };
          balance: number | string;
        }[];
      }>(
        `https://api.ethplorer.io/getAddressInfo/${address}?apiKey=freekey`,
        {},
        8000,
      );
      for (const item of payload.tokens ?? []) {
        add({
          contract: item.tokenInfo.address,
          symbol: item.tokenInfo.symbol || "UNKNOWN",
          name: item.tokenInfo.name || "Unknown token",
          decimals: Number(item.tokenInfo.decimals ?? 18),
          rawBalance: String(item.balance ?? "0"),
        });
      }
    } catch {
      // continue with other indexers
    }
  }

  if (chainId === "ethereum" || chainId === "avalanche") {
    const evmId = chainId === "ethereum" ? 1 : 43114;
    let next: string | undefined;
    for (let page = 0; page < 5; page += 1) {
      try {
        const url = new URL(
          `https://api.routescan.io/v2/network/mainnet/evm/${evmId}/address/${address}/erc20-holdings`,
        );
        url.searchParams.set("limit", "100");
        if (next) url.searchParams.set("next", next);
        const payload = await fetchJson<{
          items?: {
            tokenAddress: string;
            tokenSymbol?: string;
            tokenName?: string;
            tokenDecimals?: number;
            tokenQuantity: string;
          }[];
          link?: { next?: string };
        }>(url.toString(), {}, 8000);
        for (const item of payload.items ?? []) {
          add({
            contract: item.tokenAddress,
            symbol: item.tokenSymbol || "UNKNOWN",
            name: item.tokenName || "Unknown token",
            decimals: Number(item.tokenDecimals ?? 18),
            rawBalance: item.tokenQuantity,
          });
        }
        next = payload.link?.next;
        if (!next) break;
      } catch {
        break;
      }
    }
  }

  const blockscout = BLOCKSCOUT_BASE[chainId];
  if (blockscout) {
    try {
      const payload = await fetchJson<
        | {
            items?: {
              token?: {
                address_hash?: string;
                address?: string;
                symbol?: string;
                name?: string;
                decimals?: string;
              };
              value?: string;
            }[];
          }
        | {
            token?: {
              address_hash?: string;
              address?: string;
              symbol?: string;
              name?: string;
              decimals?: string;
            };
            value?: string;
          }[]
      >(`${blockscout}/addresses/${address}/token-balances`, {}, 8000);
      const items = Array.isArray(payload) ? payload : payload.items ?? [];
      for (const item of items) {
        const token = item.token;
        if (!token) continue;
        add({
          contract: token.address_hash || token.address || "",
          symbol: token.symbol || "UNKNOWN",
          name: token.name || "Unknown token",
          decimals: Number(token.decimals ?? 18),
          rawBalance: item.value || "0",
        });
      }
    } catch {
      // Blockscout instances may be Cloudflare-gated; RPC discovery still runs.
    }
  }

  return results;
}

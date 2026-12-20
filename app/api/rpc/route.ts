import { ALL_CHAIN_IDS, CHAINS } from "@/lib/chains";
import { getChainHealth, probeChain } from "@/lib/rpc/failover";
import { friendlyStoreError, storeErrorStatus } from "@/lib/store/errors";
import { readStore, updateChainConfig } from "@/lib/store";
import type { ChainId } from "@/lib/types";

export const maxDuration = 60;

export async function GET() {
  try {
    const store = await readStore();
    const chains = [];
    for (const chainId of ALL_CHAIN_IDS) {
      const config = store.chainConfigs.find((item) => item.chainId === chainId);
      chains.push({
        chainId,
        name: CHAINS[chainId].name,
        enabled: config?.enabled !== false,
        customRpcs: config?.customRpcs ?? [],
        endpoints: await getChainHealth(chainId),
      });
    }
    return Response.json({ chains });
  } catch (error) {
    return Response.json(
      { error: friendlyStoreError(error, "Could not load RPC settings.") },
      { status: storeErrorStatus(error) },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: "health" | "toggle" | "add-rpc" | "remove-rpc";
      chainId?: ChainId;
      enabled?: boolean;
      url?: string;
    };
    if (!body.chainId || !ALL_CHAIN_IDS.includes(body.chainId)) {
      return Response.json({ error: "Unknown chain." }, { status: 400 });
    }
    if (body.action === "health") {
      const endpoints = await probeChain(body.chainId);
      return Response.json({ endpoints });
    }
    const store = await readStore();
    const current = store.chainConfigs.find((item) => item.chainId === body.chainId);
    if (body.action === "toggle") {
      const config = await updateChainConfig(body.chainId, {
        enabled: body.enabled ?? !(current?.enabled !== false),
      });
      return Response.json({ config });
    }
    if (body.action === "add-rpc") {
      const url = (body.url || "").trim();
      if (!/^https?:\/\//i.test(url)) {
        return Response.json({ error: "RPC URL must start with http(s)." }, { status: 400 });
      }
      const customRpcs = Array.from(new Set([...(current?.customRpcs ?? []), url]));
      const config = await updateChainConfig(body.chainId, { customRpcs });
      return Response.json({ config });
    }
    if (body.action === "remove-rpc") {
      const customRpcs = (current?.customRpcs ?? []).filter((item) => item !== body.url);
      const config = await updateChainConfig(body.chainId, { customRpcs });
      return Response.json({ config });
    }
    return Response.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    return Response.json(
      { error: friendlyStoreError(error, "RPC update failed.") },
      { status: storeErrorStatus(error, 400) },
    );
  }
}

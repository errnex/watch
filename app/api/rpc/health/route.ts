import { ALL_CHAIN_IDS, CHAINS } from "@/lib/chains";
import { getChainHealth } from "@/lib/rpc/failover";
import { friendlyStoreError, storeErrorStatus } from "@/lib/store/errors";
import { readStore } from "@/lib/store";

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
        endpoints: await getChainHealth(chainId),
      });
    }
    return Response.json({ chains });
  } catch (error) {
    return Response.json(
      { error: friendlyStoreError(error, "Could not load RPC health.") },
      { status: storeErrorStatus(error) },
    );
  }
}

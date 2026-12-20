import { friendlyStoreError, storeErrorStatus } from "@/lib/store/errors";
import { readStore } from "@/lib/store";

export async function GET() {
  try {
    const store = await readStore();
    return Response.json({
      transfers: store.transfers,
      lastScanAt: store.lastScanAt,
    });
  } catch (error) {
    return Response.json(
      { error: friendlyStoreError(error, "Could not load activity.") },
      { status: storeErrorStatus(error) },
    );
  }
}

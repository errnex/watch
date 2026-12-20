import { runFullScan } from "@/lib/scan";
import { friendlyStoreError, storeErrorStatus } from "@/lib/store/errors";

export const maxDuration = 60;

export async function POST() {
  try {
    const result = await runFullScan();
    return Response.json(result);
  } catch (error) {
    return Response.json(
      { error: friendlyStoreError(error, "Scan failed.") },
      { status: storeErrorStatus(error) },
    );
  }
}

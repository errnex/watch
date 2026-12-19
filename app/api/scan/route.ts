import { runFullScan } from "@/lib/scan";

export const maxDuration = 180;

export async function POST() {
  try {
    const result = await runFullScan();
    return Response.json(result);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Scan failed." },
      { status: 500 },
    );
  }
}

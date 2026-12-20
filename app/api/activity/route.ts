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
      { error: error instanceof Error ? error.message : "Could not load activity." },
      { status: 500 },
    );
  }
}

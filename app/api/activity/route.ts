import { readStore } from "@/lib/store";

export async function GET() {
  const store = await readStore();
  return Response.json({
    transfers: store.transfers,
    lastScanAt: store.lastScanAt,
  });
}

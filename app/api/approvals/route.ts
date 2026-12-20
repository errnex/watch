import { scanAllApprovals } from "@/lib/approvals/scan";
import { readStore } from "@/lib/store";

export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const refresh = url.searchParams.get("refresh") === "1";
    const store = await readStore();
    const approvals =
      refresh || store.approvals.length === 0 ? await scanAllApprovals() : store.approvals;
    return Response.json({ approvals });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not load approvals." },
      { status: 500 },
    );
  }
}

import { scanAllApprovals } from "@/lib/approvals/scan";
import { readStore } from "@/lib/store";

export const maxDuration = 120;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const refresh = url.searchParams.get("refresh") === "1";
  const store = await readStore();
  const approvals =
    refresh || store.approvals.length === 0 ? await scanAllApprovals() : store.approvals;
  return Response.json({ approvals });
}

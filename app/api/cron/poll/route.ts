import { friendlyStoreError, storeErrorStatus } from "@/lib/store/errors";
import { pollTransfers } from "@/lib/transfers/poll";

export const maxDuration = 60;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const header = request.headers.get("authorization");
  const url = new URL(request.url);
  return header === `Bearer ${secret}` || url.searchParams.get("secret") === secret;
}

async function handle(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await pollTransfers();
    return Response.json(result);
  } catch (error) {
    return Response.json(
      { error: friendlyStoreError(error, "Poll failed.") },
      { status: storeErrorStatus(error) },
    );
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}

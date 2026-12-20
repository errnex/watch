import { friendlyStoreError, storeErrorStatus } from "@/lib/store/errors";
import { addWallet, listWallets, readStore, storeBackendName } from "@/lib/store";

export async function GET() {
  try {
    const store = await readStore();
    return Response.json({
      wallets: store.wallets,
      lastScanAt: store.lastScanAt,
      backend: storeBackendName(),
    });
  } catch (error) {
    return Response.json(
      { error: friendlyStoreError(error, "Could not load wallets.") },
      { status: storeErrorStatus(error) },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { address?: string; label?: string };
    const wallet = await addWallet(body.address ?? "", body.label);
    return Response.json({ wallet }, { status: 201 });
  } catch (error) {
    return Response.json(
      { error: friendlyStoreError(error, "Could not add wallet.") },
      { status: storeErrorStatus(error, 400) },
    );
  }
}

export async function HEAD() {
  try {
    const wallets = await listWallets();
    return new Response(null, {
      status: 200,
      headers: { "x-wallet-count": String(wallets.length) },
    });
  } catch (error) {
    return new Response(null, { status: storeErrorStatus(error) });
  }
}

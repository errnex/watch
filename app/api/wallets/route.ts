import { addWallet, listWallets, readStore, storeBackendName } from "@/lib/store";

export async function GET() {
  const store = await readStore();
  return Response.json({
    wallets: store.wallets,
    lastScanAt: store.lastScanAt,
    backend: storeBackendName(),
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { address?: string; label?: string };
    const wallet = await addWallet(body.address ?? "", body.label);
    return Response.json({ wallet }, { status: 201 });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not add wallet." },
      { status: 400 },
    );
  }
}

export async function HEAD() {
  const wallets = await listWallets();
  return new Response(null, {
    status: 200,
    headers: { "x-wallet-count": String(wallets.length) },
  });
}

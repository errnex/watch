import { friendlyStoreError, storeErrorStatus } from "@/lib/store/errors";
import { removeWallet, updateWallet } from "@/lib/store";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { label?: string; address?: string };
    const wallet = await updateWallet(id, body);
    return Response.json({ wallet });
  } catch (error) {
    return Response.json(
      { error: friendlyStoreError(error, "Could not update wallet.") },
      { status: storeErrorStatus(error, 400) },
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const wallet = await removeWallet(id);
    return Response.json({ wallet });
  } catch (error) {
    return Response.json(
      { error: friendlyStoreError(error, "Could not remove wallet.") },
      { status: storeErrorStatus(error, 400) },
    );
  }
}

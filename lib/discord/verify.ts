import nacl from "tweetnacl";

export function verifyDiscordRequest(
  rawBody: string,
  signature: string | null,
  timestamp: string | null,
  publicKey = process.env.DISCORD_PUBLIC_KEY,
): boolean {
  if (!signature || !timestamp || !publicKey) return false;
  try {
    return nacl.sign.detached.verify(
      Buffer.from(timestamp + rawBody),
      Buffer.from(signature, "hex"),
      Buffer.from(publicKey, "hex"),
    );
  } catch {
    return false;
  }
}

export function signDiscordBody(
  rawBody: string,
  timestamp: string,
  secretKey: Uint8Array,
): string {
  const signature = nacl.sign.detached(
    Buffer.from(timestamp + rawBody),
    secretKey,
  );
  return Buffer.from(signature).toString("hex");
}

import { after } from "next/server";
import { handleSlashCommand } from "@/lib/discord/commands";
import { verifyDiscordRequest } from "@/lib/discord/verify";
import { friendlyStoreError } from "@/lib/store/errors";

export const maxDuration = 60;

export async function POST(request: Request) {
  const signature = request.headers.get("x-signature-ed25519");
  const timestamp = request.headers.get("x-signature-timestamp");
  const rawBody = await request.text();

  if (!verifyDiscordRequest(rawBody, signature, timestamp)) {
    return new Response("invalid request signature", { status: 401 });
  }

  const interaction = JSON.parse(rawBody) as {
    type: number;
    application_id?: string;
    token?: string;
    data?: { name?: string; options?: { name: string; value?: string }[] };
  };

  if (interaction.type === 1) {
    return Response.json({ type: 1 });
  }

  if (interaction.type !== 2) {
    return Response.json({ type: 4, data: { content: "Unsupported interaction." } });
  }

  const slow = ["balances", "approvals", "rpc"].includes(interaction.data?.name || "");
  if (!slow) {
    try {
      const content = await handleSlashCommand(interaction);
      return Response.json({ type: 4, data: { content } });
    } catch (error) {
      return Response.json({
        type: 4,
        data: { content: friendlyStoreError(error, "Wallet Watch could not complete that command.") },
      });
    }
  }

  after(() => followUp(interaction));
  return Response.json({ type: 5 });
}

async function followUp(interaction: {
  application_id?: string;
  token?: string;
  data?: { name?: string; options?: { name: string; value?: string }[] };
}) {
  let content: string;
  try {
    content = await handleSlashCommand({ type: 2, data: interaction.data });
  } catch (error) {
    content = friendlyStoreError(error, "Wallet Watch could not complete that command.");
  }
  if (!interaction.application_id || !interaction.token) return;
  await fetch(
    `https://discord.com/api/v10/webhooks/${interaction.application_id}/${interaction.token}/messages/@original`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content }),
    },
  );
}

import { CHAINS, shortAddress } from "../chains";
import { fetchWithTimeout } from "../http";
import type { TransferEvent } from "../types";

export async function notifyTransfers(events: TransferEvent[]): Promise<void> {
  if (events.length === 0) return;
  const webhook = process.env.DISCORD_WEBHOOK_URL;
  const botToken = process.env.DISCORD_BOT_TOKEN;
  const channelId = process.env.DISCORD_CHANNEL_ID;

  for (const event of events.slice(0, 10)) {
    const embed = buildEmbed(event);
    if (webhook) {
      await postJson(webhook, { embeds: [embed] });
      continue;
    }
    if (botToken && channelId) {
      await postJson(
        `https://discord.com/api/v10/channels/${channelId}/messages`,
        { embeds: [embed] },
        { Authorization: `Bot ${botToken}` },
      );
    }
  }
}

function buildEmbed(event: TransferEvent) {
  const color = event.status === "SUSPICIOUS / SCAM" ? 0xef4444 : event.direction === "IN" ? 0x22c55e : 0xf59e0b;
  return {
    title: `${event.direction} ${event.amount} ${event.tokenSymbol} on ${event.chainName}`,
    url: event.explorerUrl,
    color,
    fields: [
      { name: "Wallet", value: `${event.walletLabel} (${shortAddress(event.walletAddress)})`, inline: true },
      { name: "Direction", value: event.direction, inline: true },
      { name: "Chain", value: event.chainName, inline: true },
      { name: "Token", value: `${event.tokenSymbol}\n${event.tokenContract}`, inline: false },
      { name: "Amount", value: event.amount, inline: true },
      { name: "Risk", value: event.status, inline: true },
      { name: "Explorer", value: event.explorerUrl, inline: false },
    ],
    timestamp: event.timestamp,
    footer: { text: `${CHAINS[event.chainId].name} watch-only alert` },
  };
}

async function postJson(
  url: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<void> {
  const response = await fetchWithTimeout(
    url,
    {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    },
    8000,
  );
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Discord notify failed (${response.status}): ${text.slice(0, 180)}`);
  }
}

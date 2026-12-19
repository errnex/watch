import { DISCORD_COMMANDS } from "../lib/discord/commands";

async function main() {
  const applicationId = process.env.DISCORD_APPLICATION_ID;
  const botToken = process.env.DISCORD_BOT_TOKEN;
  if (!applicationId || !botToken) {
    throw new Error("Set DISCORD_APPLICATION_ID and DISCORD_BOT_TOKEN before registering commands.");
  }

  const response = await fetch(
    `https://discord.com/api/v10/applications/${applicationId}/commands`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bot ${botToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(DISCORD_COMMANDS),
    },
  );
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Discord command registration failed (${response.status}): ${text}`);
  }
  console.log("Registered slash commands:");
  console.log(text);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

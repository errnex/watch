import nacl from "tweetnacl";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleSlashCommand } from "../lib/discord/commands";
import { signDiscordBody, verifyDiscordRequest } from "../lib/discord/verify";
import { addWallet, setStoreForTests } from "../lib/store";
import { useTempStore } from "./setup-store";

describe("Discord Ed25519 verification", () => {
  it("accepts a valid signature and rejects a tampered body", () => {
    const keyPair = nacl.sign.keyPair();
    const publicKey = Buffer.from(keyPair.publicKey).toString("hex");
    const body = JSON.stringify({ type: 1 });
    const timestamp = "1710000000";
    const signature = signDiscordBody(body, timestamp, keyPair.secretKey);

    expect(verifyDiscordRequest(body, signature, timestamp, publicKey)).toBe(true);
    expect(verifyDiscordRequest(`${body} `, signature, timestamp, publicKey)).toBe(false);
    expect(verifyDiscordRequest(body, signature, timestamp, "00".repeat(32))).toBe(false);
  });
});

describe("Discord slash command handlers", () => {
  beforeEach(async () => {
    await useTempStore();
  });

  afterEach(() => {
    setStoreForTests(null);
  });

  it("adds, lists, and removes wallets through slash commands", async () => {
    const added = await handleSlashCommand({
      type: 2,
      data: {
        name: "add",
        options: [
          { name: "address", value: "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed" },
          { name: "label", value: "Ops" },
        ],
      },
    });
    expect(added).toMatch(/Added/);

    const listed = await handleSlashCommand({ type: 2, data: { name: "wallets" } });
    expect(listed).toContain("Ops");
    expect(listed).toContain("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed");

    const removed = await handleSlashCommand({
      type: 2,
      data: { name: "remove", options: [{ name: "target", value: "Ops" }] },
    });
    expect(removed).toMatch(/Removed/);
  });

  it("rejects an invalid address on /add", async () => {
    const result = await handleSlashCommand({
      type: 2,
      data: { name: "add", options: [{ name: "address", value: "0x123" }] },
    });
    expect(result.toLowerCase()).toMatch(/evm|address|invalid/);
  });

  it("returns a friendly quota message when Redis rejects /wallets", async () => {
    setStoreForTests({
      read: async () => {
        throw new Error(
          'ERR This database has reached current Fixed plan limits. Please upgrade manually or enable auto upgrade on Upstash Console, command was: [["get","wallet-watch:store"]]',
        );
      },
      write: async () => undefined,
      update: async () => {
        throw new Error("unused");
      },
    });
    const result = await handleSlashCommand({ type: 2, data: { name: "wallets" } });
    expect(result).toMatch(/free plan limit/i);
    expect(result).not.toMatch(/command was/i);
  });

  it("reports a missing wallet for /balances", async () => {
    await addWallet("vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg", "Sol");
    const result = await handleSlashCommand({
      type: 2,
      data: { name: "balances", options: [{ name: "target", value: "missing" }] },
    });
    expect(result).toBe("Wallet not found.");
  });
});

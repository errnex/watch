import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addWallet, listWallets, removeWallet, updateWallet } from "../lib/store";
import { setStoreForTests } from "../lib/store";
import { useTempStore } from "./setup-store";

describe("shared store operations", () => {
  beforeEach(async () => {
    await useTempStore();
  });

  afterEach(() => {
    setStoreForTests(null);
  });

  it("adds, edits, lists, and removes wallets", async () => {
    const created = await addWallet(
      "0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed",
      "Treasury",
    );
    expect(created.label).toBe("Treasury");
    expect(created.kind).toBe("evm");

    const listed = await listWallets();
    expect(listed).toHaveLength(1);

    const updated = await updateWallet(created.id, { label: "Cold Treasury" });
    expect(updated.label).toBe("Cold Treasury");

    await removeWallet("Cold Treasury");
    expect(await listWallets()).toHaveLength(0);
  });

  it("rejects duplicate addresses and invalid input", async () => {
    await addWallet("vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg", "Sol");
    await expect(
      addWallet("vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg", "Again"),
    ).rejects.toThrow(/already/i);
    await expect(addWallet("0x123", "Bad")).rejects.toThrow(/EVM|address/i);
  });
});

import { describe, expect, it } from "vitest";
import { isExpired, remainingMs } from "../lib/async";

describe("scan deadlines", () => {
  it("reports remaining time and expiry", () => {
    const deadline = Date.now() + 1_000;
    expect(remainingMs(deadline)).toBeGreaterThan(0);
    expect(isExpired(deadline)).toBe(false);
    expect(isExpired(Date.now() - 5)).toBe(true);
    expect(remainingMs(Date.now() - 5)).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import { formatUnits } from "../lib/format";

describe("formatUnits", () => {
  it("keeps stablecoin precision", () => {
    expect(formatUnits("91976095", 6)).toBe("91.976095");
  });

  it("shows dust balances instead of rounding them to zero", () => {
    expect(formatUnits("1", 18)).toBe("0.000000000000000001");
  });
});

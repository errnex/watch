import { describe, expect, it } from "vitest";
import { classifyTokenRisk } from "../lib/risk";

describe("classifyTokenRisk", () => {
  it("does not treat 'source not verified' as a verified signal", () => {
    const risk = classifyTokenRisk(["GoPlus: source not verified"], false);
    expect(risk.status).toBe("UNVERIFIED");
  });

  it("keeps trust-list tokens verified", () => {
    const risk = classifyTokenRisk(["GoPlus: trust list"], false);
    expect(risk.status).toBe("VERIFIED");
  });

  it("flags honeypot notes as suspicious", () => {
    const risk = classifyTokenRisk(["GoPlus: honeypot"], false);
    expect(risk.status).toBe("SUSPICIOUS / SCAM");
  });
});

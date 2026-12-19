import { describe, expect, it } from "vitest";
import {
  detectAddressKind,
  validateAddress,
  validateEvmAddress,
  validateSolanaAddress,
} from "../lib/addresses";

describe("address validation", () => {
  it("accepts a checksummed EVM address", () => {
    const result = validateEvmAddress("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed");
    expect(result.ok).toBe(true);
    expect(result.kind).toBe("evm");
    expect(result.normalized).toBe("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed");
  });

  it("accepts an all-lowercase EVM address and normalizes checksum", () => {
    const result = validateEvmAddress("0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed");
    expect(result.ok).toBe(true);
    expect(result.normalized).toBe("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed");
  });

  it("rejects an EVM address with a bad checksum", () => {
    const result = validateEvmAddress("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAeD");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/checksum/i);
  });

  it("accepts a valid Solana address", () => {
    const result = validateSolanaAddress("vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg");
    expect(result.ok).toBe(true);
    expect(result.kind).toBe("solana");
  });

  it("rejects a Solana address that does not decode to 32 bytes", () => {
    const result = validateSolanaAddress("11111111111111111111111111111111");
    expect(result.ok).toBe(true);
    const short = validateSolanaAddress("not-a-solana-address");
    expect(short.ok).toBe(false);
  });

  it("auto-detects EVM vs Solana", () => {
    expect(detectAddressKind("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed")).toBe("evm");
    expect(detectAddressKind("vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg")).toBe("solana");
    expect(validateAddress("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed").kind).toBe("evm");
    expect(validateAddress("vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg").kind).toBe("solana");
  });
});

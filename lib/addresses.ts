import bs58 from "bs58";
import { getAddress, isAddress } from "viem";
import type { AddressValidation, ChainKind } from "./types";

const EVM_RE = /^0x[0-9a-fA-F]{40}$/;
const SOLANA_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function detectAddressKind(input: string): ChainKind | null {
  const value = input.trim();
  if (EVM_RE.test(value)) return "evm";
  if (SOLANA_RE.test(value) && !value.startsWith("0x")) return "solana";
  return null;
}

export function validateEvmAddress(input: string): AddressValidation {
  const value = input.trim();
  if (!EVM_RE.test(value)) {
    return { ok: false, error: "EVM address must be 0x followed by 40 hex characters." };
  }
  if (!isAddress(value, { strict: false })) {
    return { ok: false, error: "Invalid EVM address." };
  }

  const body = value.slice(2);
  const mixedCase = body !== body.toLowerCase() && body !== body.toUpperCase();
  if (mixedCase) {
    try {
      const checksummed = getAddress(value);
      if (checksummed !== value) {
        return {
          ok: false,
          error: "EVM checksum mismatch. Paste the checksummed address or use all-lowercase.",
        };
      }
    } catch {
      return { ok: false, error: "Invalid EVM checksum." };
    }
  }

  return { ok: true, kind: "evm", normalized: getAddress(value) };
}

export function validateSolanaAddress(input: string): AddressValidation {
  const value = input.trim();
  if (!SOLANA_RE.test(value)) {
    return {
      ok: false,
      error: "Solana address must be base58 and 32–44 characters.",
    };
  }
  try {
    const decoded = bs58.decode(value);
    if (decoded.length !== 32) {
      return { ok: false, error: "Solana address must decode to 32 bytes." };
    }
  } catch {
    return { ok: false, error: "Invalid Solana base58 address." };
  }
  return { ok: true, kind: "solana", normalized: value };
}

export function validateAddress(input: string): AddressValidation {
  const value = input.trim();
  if (!value) {
    return { ok: false, error: "Address is required." };
  }
  const kind = detectAddressKind(value);
  if (kind === "evm") return validateEvmAddress(value);
  if (kind === "solana") return validateSolanaAddress(value);
  if (value.startsWith("0x")) return validateEvmAddress(value);
  return {
    ok: false,
    error: "Could not detect address type. Use an EVM 0x address or a Solana base58 address.",
  };
}

export function addressesEqual(a: string, b: string): boolean {
  if (a.startsWith("0x") || b.startsWith("0x")) {
    return a.toLowerCase() === b.toLowerCase();
  }
  return a === b;
}

import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "./chains";
import { rpcCall } from "./rpc/failover";

export interface SolanaTokenAccount {
  pubkey: string;
  mint: string;
  owner: string;
  amount: string;
  decimals: number;
  delegate?: string;
  delegatedAmount?: string;
  program: "spl" | "token-2022";
}

interface ParsedTokenAccounts {
  value: {
    pubkey: string;
    account: {
      data: {
        parsed?: {
          info?: {
            mint: string;
            owner: string;
            tokenAmount?: { amount: string; decimals: number };
            delegate?: string;
            delegatedAmount?: { amount: string };
          };
        };
      };
    };
  }[];
}

export async function solanaBalance(address: string): Promise<bigint> {
  const result = await rpcCall<{ value: number }>("solana", "getBalance", [address]);
  return BigInt(result.value ?? 0);
}

export async function solanaTokenAccounts(owner: string): Promise<SolanaTokenAccount[]> {
  const programs: { id: string; program: "spl" | "token-2022" }[] = [
    { id: TOKEN_PROGRAM_ID, program: "spl" },
    { id: TOKEN_2022_PROGRAM_ID, program: "token-2022" },
  ];
  const accounts: SolanaTokenAccount[] = [];
  for (const program of programs) {
    const result = await rpcCall<ParsedTokenAccounts>("solana", "getTokenAccountsByOwner", [
      owner,
      { programId: program.id },
      { encoding: "jsonParsed" },
    ]);
    for (const item of result.value ?? []) {
      const info = item.account.data.parsed?.info;
      if (!info?.mint || !info.tokenAmount) continue;
      accounts.push({
        pubkey: item.pubkey,
        mint: info.mint,
        owner: info.owner,
        amount: info.tokenAmount.amount,
        decimals: info.tokenAmount.decimals,
        delegate: info.delegate,
        delegatedAmount: info.delegatedAmount?.amount,
        program: program.program,
      });
    }
  }
  return accounts;
}

export async function solanaSignatures(
  address: string,
  until?: string,
  limit = 25,
): Promise<{ signature: string; slot: number; blockTime: number | null; err: unknown }[]> {
  return rpcCall("solana", "getSignaturesForAddress", [
    address,
    { limit, ...(until ? { until } : {}) },
  ]);
}

export async function solanaTransaction(signature: string): Promise<{
  slot: number;
  blockTime: number | null;
  meta?: {
    err: unknown;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances?: {
      mint: string;
      owner?: string;
      uiTokenAmount: { amount: string; decimals: number };
    }[];
    postTokenBalances?: {
      mint: string;
      owner?: string;
      uiTokenAmount: { amount: string; decimals: number };
    }[];
  };
  transaction: { message: { accountKeys: ({ pubkey: string } | string)[] } };
} | null> {
  return rpcCall("solana", "getTransaction", [
    signature,
    { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 },
  ]);
}

export async function solanaMintSymbol(mint: string): Promise<{ symbol: string; name: string }> {
  try {
    const matches = await fetch(
      `https://lite-api.jup.ag/tokens/v2/search?query=${mint}`,
    ).then((response) => response.json() as Promise<{ id: string; symbol?: string; name?: string }[]>);
    const match = matches.find((item) => item.id === mint);
    if (match) {
      return { symbol: match.symbol || "UNKNOWN", name: match.name || "Unknown token" };
    }
  } catch {
    // fall through
  }
  return { symbol: mint.slice(0, 4), name: "Unknown SPL token" };
}

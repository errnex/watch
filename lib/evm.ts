import {
  decodeFunctionResult,
  encodeFunctionData,
  erc20Abi,
  hexToBigInt,
  type Hex,
} from "viem";
import { isExpired } from "./async";
import { rpcCall } from "./rpc/failover";
import type { ChainId } from "./types";

const erc721Abi = [
  {
    type: "function",
    name: "isApprovedForAll",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "operator", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "supportsInterface",
    stateMutability: "view",
    inputs: [{ name: "interfaceId", type: "bytes4" }],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

export async function evmBlockNumber(chainId: ChainId): Promise<bigint> {
  const hex = await rpcCall<string>(chainId, "eth_blockNumber");
  return hexToBigInt(hex as Hex);
}

export async function evmGetBalance(chainId: ChainId, address: string): Promise<bigint> {
  const hex = await rpcCall<string>(chainId, "eth_getBalance", [address, "latest"]);
  return hexToBigInt(hex as Hex);
}

export async function evmCall(
  chainId: ChainId,
  to: string,
  data: Hex,
): Promise<Hex> {
  return rpcCall<Hex>(chainId, "eth_call", [{ to, data }, "latest"]);
}

export async function erc20Balance(
  chainId: ChainId,
  token: string,
  owner: string,
): Promise<bigint> {
  const data = encodeFunctionData({
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [owner as Hex],
  });
  const result = await evmCall(chainId, token, data);
  return decodeFunctionResult({
    abi: erc20Abi,
    functionName: balanceOfName,
    data: result,
  }) as bigint;
}

const balanceOfName = "balanceOf" as const;

export async function erc20Allowance(
  chainId: ChainId,
  token: string,
  owner: string,
  spender: string,
): Promise<bigint> {
  const data = encodeFunctionData({
    abi: erc20Abi,
    functionName: "allowance",
    args: [owner as Hex, spender as Hex],
  });
  const result = await evmCall(chainId, token, data);
  return decodeFunctionResult({
    abi: erc20Abi,
    functionName: "allowance",
    data: result,
  }) as bigint;
}

export async function erc20Metadata(
  chainId: ChainId,
  token: string,
): Promise<{ symbol: string; name: string; decimals: number }> {
  const [symbol, name, decimals] = await Promise.all([
    safeErc20String(chainId, token, "symbol"),
    safeErc20String(chainId, token, "name"),
    safeErc20Decimals(chainId, token),
  ]);
  return {
    symbol: symbol || "UNKNOWN",
    name: name || "Unknown token",
    decimals,
  };
}

async function safeErc20String(
  chainId: ChainId,
  token: string,
  functionName: "symbol" | "name",
): Promise<string> {
  try {
    const data = encodeFunctionData({ abi: erc20Abi, functionName });
    const result = await evmCall(chainId, token, data);
    try {
      return String(
        decodeFunctionResult({ abi: erc20Abi, functionName, data: result }),
      );
    } catch {
      return decodeBytes32String(result);
    }
  } catch {
    return "";
  }
}

function decodeBytes32String(value: string): string {
  const hex = value.replace(/^0x/, "");
  if (hex.length < 64) return "";
  const bytes = Buffer.from(hex.slice(0, 64), "hex");
  return bytes.toString("utf8").replace(/\0/g, "").trim();
}

async function safeErc20Decimals(chainId: ChainId, token: string): Promise<number> {
  try {
    const data = encodeFunctionData({ abi: erc20Abi, functionName: "decimals" });
    const result = await evmCall(chainId, token, data);
    return Number(
      decodeFunctionResult({ abi: erc20Abi, functionName: "decimals", data: result }),
    );
  } catch {
    return 18;
  }
}

export async function isApprovedForAll(
  chainId: ChainId,
  token: string,
  owner: string,
  operator: string,
): Promise<boolean> {
  try {
    const data = encodeFunctionData({
      abi: erc721Abi,
      functionName: "isApprovedForAll",
      args: [owner as Hex, operator as Hex],
    });
    const result = await evmCall(chainId, token, data);
    return Boolean(
      decodeFunctionResult({
        abi: erc721Abi,
        functionName: "isApprovedForAll",
        data: result,
      }),
    );
  } catch {
    return false;
  }
}

export interface RpcLog {
  address: string;
  topics: string[];
  data: string;
  blockNumber: string;
  transactionHash: string;
  logIndex: string;
}

export async function evmGetLogs(
  chainId: ChainId,
  filter: Record<string, unknown>,
): Promise<RpcLog[]> {
  return rpcCall<RpcLog[]>(chainId, "eth_getLogs", [filter]);
}

export async function evmGetLogsChunked(
  chainId: ChainId,
  fromBlock: bigint,
  toBlock: bigint,
  topics: (string | null)[],
  address?: string,
  options: { deadline?: number; initialSpan?: bigint } = {},
): Promise<RpcLog[]> {
  const logs: RpcLog[] = [];
  let cursor = fromBlock;
  let span = options.initialSpan ?? 2_000n;
  while (cursor <= toBlock) {
    if (isExpired(options.deadline)) break;
    const end = cursor + span - 1n > toBlock ? toBlock : cursor + span - 1n;
    try {
      const chunk = await evmGetLogs(chainId, {
        fromBlock: `0x${cursor.toString(16)}`,
        toBlock: `0x${end.toString(16)}`,
        topics,
        ...(address ? { address } : {}),
      });
      logs.push(...chunk);
      cursor = end + 1n;
      if (span < 8_000n) span *= 2n;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (span > 20n && /range|limit|too large|exceed|limited to/i.test(message)) {
        span = span / 2n;
        continue;
      }
      throw error;
    }
  }
  return logs;
}

export async function evmGetTransaction(
  chainId: ChainId,
  hash: string,
): Promise<{ from: string; to: string | null; value: string; blockNumber: string } | null> {
  return rpcCall(chainId, "eth_getTransactionByHash", [hash]);
}

export async function evmGetBlock(
  chainId: ChainId,
  blockNumber: bigint,
): Promise<{
  timestamp: string;
  transactions: { hash: string; from: string; to: string | null; value: string }[];
} | null> {
  return rpcCall(chainId, "eth_getBlockByNumber", [
    `0x${blockNumber.toString(16)}`,
    true,
  ]);
}

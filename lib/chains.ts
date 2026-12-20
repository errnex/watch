import type { ChainId, ChainKind, EvmChainId } from "./types";

export interface ChainDefinition {
  id: ChainId;
  kind: ChainKind;
  name: string;
  nativeSymbol: string;
  nativeName: string;
  decimals: number;
  evmChainId?: number;
  explorerTx: (hash: string) => string;
  explorerAddress: (address: string) => string;
  explorerToken: (address: string) => string;
  defaultRpcs: string[];
}

export const EVM_CHAIN_IDS: EvmChainId[] = [
  "ethereum",
  "base",
  "arbitrum",
  "optimism",
  "bsc",
  "polygon",
  "avalanche",
];

export const ALL_CHAIN_IDS: ChainId[] = [...EVM_CHAIN_IDS, "solana"];

export const CHAINS: Record<ChainId, ChainDefinition> = {
  ethereum: {
    id: "ethereum",
    kind: "evm",
    name: "Ethereum",
    nativeSymbol: "ETH",
    nativeName: "Ether",
    decimals: 18,
    evmChainId: 1,
    explorerTx: (hash) => `https://etherscan.io/tx/${hash}`,
    explorerAddress: (address) => `https://etherscan.io/address/${address}`,
    explorerToken: (address) => `https://etherscan.io/token/${address}`,
    defaultRpcs: [
      "https://ethereum-rpc.publicnode.com",
      "https://rpc.mevblocker.io",
      "https://cloudflare-eth.com",
      "https://1rpc.io/eth",
      "https://rpc.flashbots.net",
    ],
  },
  base: {
    id: "base",
    kind: "evm",
    name: "Base",
    nativeSymbol: "ETH",
    nativeName: "Ether",
    decimals: 18,
    evmChainId: 8453,
    explorerTx: (hash) => `https://basescan.org/tx/${hash}`,
    explorerAddress: (address) => `https://basescan.org/address/${address}`,
    explorerToken: (address) => `https://basescan.org/token/${address}`,
    defaultRpcs: [
      "https://base-rpc.publicnode.com",
      "https://base.gateway.tenderly.co",
      "https://mainnet.base.org",
      "https://1rpc.io/base",
    ],
  },
  arbitrum: {
    id: "arbitrum",
    kind: "evm",
    name: "Arbitrum",
    nativeSymbol: "ETH",
    nativeName: "Ether",
    decimals: 18,
    evmChainId: 42161,
    explorerTx: (hash) => `https://arbiscan.io/tx/${hash}`,
    explorerAddress: (address) => `https://arbiscan.io/address/${address}`,
    explorerToken: (address) => `https://arbiscan.io/token/${address}`,
    defaultRpcs: [
      "https://arbitrum-one-rpc.publicnode.com",
      "https://arb1.arbitrum.io/rpc",
      "https://1rpc.io/arb",
    ],
  },
  optimism: {
    id: "optimism",
    kind: "evm",
    name: "Optimism",
    nativeSymbol: "ETH",
    nativeName: "Ether",
    decimals: 18,
    evmChainId: 10,
    explorerTx: (hash) => `https://optimistic.etherscan.io/tx/${hash}`,
    explorerAddress: (address) =>
      `https://optimistic.etherscan.io/address/${address}`,
    explorerToken: (address) =>
      `https://optimistic.etherscan.io/token/${address}`,
    defaultRpcs: [
      "https://optimism-rpc.publicnode.com",
      "https://mainnet.optimism.io",
      "https://optimism.gateway.tenderly.co",
      "https://1rpc.io/op",
    ],
  },
  bsc: {
    id: "bsc",
    kind: "evm",
    name: "BNB Chain",
    nativeSymbol: "BNB",
    nativeName: "BNB",
    decimals: 18,
    evmChainId: 56,
    explorerTx: (hash) => `https://bscscan.com/tx/${hash}`,
    explorerAddress: (address) => `https://bscscan.com/address/${address}`,
    explorerToken: (address) => `https://bscscan.com/token/${address}`,
    defaultRpcs: [
      "https://bsc-rpc.publicnode.com",
      "https://bsc-dataseed.bnbchain.org",
      "https://bsc-dataseed.binance.org",
      "https://1rpc.io/bnb",
    ],
  },
  polygon: {
    id: "polygon",
    kind: "evm",
    name: "Polygon",
    nativeSymbol: "POL",
    nativeName: "POL",
    decimals: 18,
    evmChainId: 137,
    explorerTx: (hash) => `https://polygonscan.com/tx/${hash}`,
    explorerAddress: (address) => `https://polygonscan.com/address/${address}`,
    explorerToken: (address) => `https://polygonscan.com/token/${address}`,
    defaultRpcs: [
      "https://polygon-bor-rpc.publicnode.com",
      "https://polygon.gateway.tenderly.co",
      "https://1rpc.io/matic",
    ],
  },
  avalanche: {
    id: "avalanche",
    kind: "evm",
    name: "Avalanche",
    nativeSymbol: "AVAX",
    nativeName: "Avalanche",
    decimals: 18,
    evmChainId: 43114,
    explorerTx: (hash) => `https://snowtrace.io/tx/${hash}`,
    explorerAddress: (address) => `https://snowtrace.io/address/${address}`,
    explorerToken: (address) => `https://snowtrace.io/token/${address}`,
    defaultRpcs: [
      "https://avalanche-c-chain-rpc.publicnode.com",
      "https://avalanche.gateway.tenderly.co",
      "https://api.avax.network/ext/bc/C/rpc",
      "https://1rpc.io/avax/c",
    ],
  },
  solana: {
    id: "solana",
    kind: "solana",
    name: "Solana",
    nativeSymbol: "SOL",
    nativeName: "Solana",
    decimals: 9,
    explorerTx: (hash) => `https://solscan.io/tx/${hash}`,
    explorerAddress: (address) => `https://solscan.io/account/${address}`,
    explorerToken: (address) => `https://solscan.io/token/${address}`,
    defaultRpcs: [
      "https://api.mainnet-beta.solana.com",
      "https://solana-rpc.publicnode.com",
      "https://solana.leorpc.com/?api_key=FREE",
      "https://solana-mainnet.gateway.tatum.io",
    ],
  },
};

export const PERMIT2_ADDRESS = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
export const MULTICALL3_ADDRESS = "0xcA11bde05977b3631167028862bE2a173976CA11";

export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID =
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
export const APPROVAL_TOPIC =
  "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925";
export const APPROVAL_FOR_ALL_TOPIC =
  "0x17307eab39ab6107e8899845ad3d59bd9653f200f220920489ca2b5937696c31";

export const BLOCKSCOUT_BASE: Partial<Record<EvmChainId, string>> = {
  ethereum: "https://eth.blockscout.com/api/v2",
  base: "https://base.blockscout.com/api/v2",
  arbitrum: "https://arbitrum.blockscout.com/api/v2",
  optimism: "https://explorer.optimism.io/api/v2",
  polygon: "https://polygon.blockscout.com/api/v2",
};

export function chainByEvmId(evmChainId: number): ChainDefinition | undefined {
  return Object.values(CHAINS).find((chain) => chain.evmChainId === evmChainId);
}

export function revokeCashUrl(address: string, evmChainId: number): string {
  return `https://revoke.cash/address/${address}?chainId=${evmChainId}`;
}

export function shortAddress(address: string, size = 4): string {
  if (address.length <= size * 2 + 2) return address;
  return `${address.slice(0, size + (address.startsWith("0x") ? 2 : 0))}…${address.slice(-size)}`;
}

export function padTopicAddress(address: string): string {
  return `0x${address.toLowerCase().replace(/^0x/, "").padStart(64, "0")}`;
}

export function topicToAddress(topic: string): string {
  return `0x${topic.slice(-40)}`;
}

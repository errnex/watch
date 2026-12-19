export type ChainKind = "evm" | "solana";

export type EvmChainId =
  | "ethereum"
  | "base"
  | "arbitrum"
  | "optimism"
  | "bsc"
  | "polygon"
  | "avalanche";

export type ChainId = EvmChainId | "solana";

export type TokenStatus = "VERIFIED" | "UNVERIFIED" | "SUSPICIOUS / SCAM";

export type RiskSeverity = "HIGH" | "MEDIUM" | "LOW";

export type RpcHealthStatus = "healthy" | "degraded" | "down";

export type TransferDirection = "IN" | "OUT";

export interface Wallet {
  id: string;
  address: string;
  label: string;
  kind: ChainKind;
  createdAt: string;
  updatedAt: string;
}

export interface TokenHolding {
  id: string;
  walletId: string;
  walletLabel: string;
  walletAddress: string;
  chainId: ChainId;
  chainName: string;
  kind: "native" | "erc20" | "spl" | "token-2022";
  contractOrMint: string;
  symbol: string;
  name: string;
  decimals: number;
  rawBalance: string;
  formattedBalance: string;
  status: TokenStatus;
  riskNotes: string[];
  updatedAt: string;
}

export interface ApprovalRecord {
  id: string;
  walletId: string;
  walletLabel: string;
  walletAddress: string;
  chainId: ChainId;
  chainName: string;
  kind: "erc20" | "erc721" | "erc1155" | "permit2" | "spl-delegate";
  tokenAddress: string;
  tokenSymbol: string;
  spenderOrDelegate: string;
  spenderLabel?: string;
  allowance: string;
  unlimited: boolean;
  severity: RiskSeverity;
  reasons: string[];
  revokeUrl: string;
  revokeHint: string;
  updatedAt: string;
}

export interface TransferEvent {
  id: string;
  walletId: string;
  walletLabel: string;
  walletAddress: string;
  chainId: ChainId;
  chainName: string;
  direction: TransferDirection;
  txHash: string;
  tokenSymbol: string;
  tokenContract: string;
  amount: string;
  status: TokenStatus;
  explorerUrl: string;
  timestamp: string;
  blockOrSlot?: string;
}

export interface Checkpoint {
  walletId: string;
  chainId: ChainId;
  blockNumber?: string;
  signature?: string;
  updatedAt: string;
}

export interface RpcEndpointHealth {
  url: string;
  chainId: ChainId;
  custom: boolean;
  status: RpcHealthStatus;
  latencyMs: number | null;
  lastError: string | null;
  lastCheckedAt: string | null;
  consecutiveFailures: number;
  cooldownUntil: number | null;
  successes: number;
  failures: number;
}

export interface ChainRpcConfig {
  chainId: ChainId;
  enabled: boolean;
  customRpcs: string[];
}

export interface StoreData {
  wallets: Wallet[];
  transfers: TransferEvent[];
  checkpoints: Checkpoint[];
  tokens: TokenHolding[];
  approvals: ApprovalRecord[];
  chainConfigs: ChainRpcConfig[];
  rpcHealth: RpcEndpointHealth[];
  lastScanAt: string | null;
}

export interface AddressValidation {
  ok: boolean;
  kind?: ChainKind;
  normalized?: string;
  error?: string;
}

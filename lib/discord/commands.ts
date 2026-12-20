import { ALL_CHAIN_IDS, CHAINS, shortAddress } from "../chains";
import { scanWalletApprovals } from "../approvals/scan";
import { getChainHealth } from "../rpc/failover";
import { friendlyStoreError } from "../store/errors";
import {
  addWallet,
  findWallet,
  readStore,
  removeWallet,
} from "../store";
import { scanWalletTokens } from "../tokens/scan";

export const DISCORD_COMMANDS = [
  {
    name: "wallets",
    description: "List all tracked watch-only wallets",
  },
  {
    name: "add",
    description: "Add a watch-only EVM or Solana wallet",
    options: [
      {
        name: "address",
        description: "Public EVM 0x address or Solana base58 address",
        type: 3,
        required: true,
      },
      {
        name: "label",
        description: "Optional wallet label",
        type: 3,
        required: false,
      },
    ],
  },
  {
    name: "remove",
    description: "Remove a tracked wallet by address or label",
    options: [
      {
        name: "target",
        description: "Wallet address or label",
        type: 3,
        required: true,
      },
    ],
  },
  {
    name: "balances",
    description: "Quick token summary, including suspicious/scam token count",
    options: [
      {
        name: "target",
        description: "Wallet address or label",
        type: 3,
        required: true,
      },
    ],
  },
  {
    name: "approvals",
    description: "List active or suspicious on-chain approvals and revoke links",
    options: [
      {
        name: "target",
        description: "Wallet address or label",
        type: 3,
        required: true,
      },
    ],
  },
  {
    name: "rpc",
    description: "Show current free RPC failover health across chains",
  },
] as const;

interface InteractionOption {
  name: string;
  value?: string;
}

export interface DiscordInteraction {
  type: number;
  data?: {
    name?: string;
    options?: InteractionOption[];
  };
}

export async function handleSlashCommand(interaction: DiscordInteraction): Promise<string> {
  try {
    return await dispatchSlashCommand(interaction);
  } catch (error) {
    return friendlyStoreError(error, "Wallet Watch could not complete that command.");
  }
}

async function dispatchSlashCommand(interaction: DiscordInteraction): Promise<string> {
  const name = interaction.data?.name;
  const options = interaction.data?.options ?? [];
  const value = (optionName: string) =>
    String(options.find((option) => option.name === optionName)?.value ?? "");

  switch (name) {
    case "wallets":
      return commandWallets();
    case "add":
      return commandAdd(value("address"), value("label") || undefined);
    case "remove":
      return commandRemove(value("target"));
    case "balances":
      return commandBalances(value("target"));
    case "approvals":
      return commandApprovals(value("target"));
    case "rpc":
      return commandRpc();
    default:
      return "Unknown command.";
  }
}

async function commandWallets(): Promise<string> {
  const wallets = (await readStore()).wallets;
  if (wallets.length === 0) return "No wallets are being tracked yet.";
  return wallets
    .map(
      (wallet) =>
        `• **${wallet.label}** · ${wallet.kind.toUpperCase()} · \`${wallet.address}\``,
    )
    .join("\n");
}

async function commandAdd(address: string, label?: string): Promise<string> {
  try {
    const wallet = await addWallet(address, label);
    return `Added **${wallet.label}** (${wallet.kind.toUpperCase()}) \`${wallet.address}\`.`;
  } catch (error) {
    return friendlyStoreError(error, "Could not add wallet.");
  }
}

async function commandRemove(target: string): Promise<string> {
  try {
    const wallet = await removeWallet(target);
    return `Removed **${wallet.label}** \`${wallet.address}\`.`;
  } catch (error) {
    return friendlyStoreError(error, "Could not remove wallet.");
  }
}

async function commandBalances(target: string): Promise<string> {
  const store = await readStore();
  const wallet = findWallet(store.wallets, target);
  if (!wallet) return "Wallet not found.";
  const tokens = await scanWalletTokens(wallet, store.chainConfigs, undefined, store.tokens);
  const suspicious = tokens.filter((token) => token.status === "SUSPICIOUS / SCAM").length;
  const lines = tokens
    .slice(0, 12)
    .map(
      (token) =>
        `• ${token.chainName}: ${token.formattedBalance} ${token.symbol} [${token.status}]`,
    );
  return [
    `**${wallet.label}** \`${shortAddress(wallet.address, 6)}\``,
    `${tokens.length} holdings · ${suspicious} suspicious/scam`,
    ...lines,
  ].join("\n");
}

async function commandApprovals(target: string): Promise<string> {
  const store = await readStore();
  const wallet = findWallet(store.wallets, target);
  if (!wallet) return "Wallet not found.";
  const approvals = await scanWalletApprovals(wallet, store.chainConfigs, undefined, store.tokens);
  if (approvals.length === 0) {
    return `No active on-chain approvals found for **${wallet.label}**. Browser dApp Connect state is not visible on-chain.`;
  }
  return approvals
    .slice(0, 10)
    .map(
      (approval) =>
        `• [${approval.severity}] ${approval.chainName} ${approval.tokenSymbol} → \`${shortAddress(approval.spenderOrDelegate)}\`\n${approval.reasons[0]}\n${approval.revokeUrl}`,
    )
    .join("\n\n");
}

async function commandRpc(): Promise<string> {
  const store = await readStore();
  const lines: string[] = [];
  for (const chainId of ALL_CHAIN_IDS) {
    const enabled = store.chainConfigs.find((item) => item.chainId === chainId)?.enabled !== false;
    if (!enabled) {
      lines.push(`**${CHAINS[chainId].name}**: disabled`);
      continue;
    }
    const health = await getChainHealth(chainId);
    const active = health.find((item) => item.status === "healthy") ?? health[0];
    const down = health.filter((item) => item.status === "down").length;
    lines.push(
      `**${CHAINS[chainId].name}**: ${active?.status ?? "unknown"} · ${active?.url ?? "n/a"} · ${down} down`,
    );
  }
  return lines.join("\n");
}

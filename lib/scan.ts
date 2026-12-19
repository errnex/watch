import { scanAllApprovals } from "./approvals/scan";
import { pollTransfers } from "./transfers/poll";
import { scanAllTokens } from "./tokens/scan";

export async function runFullScan() {
  const tokens = await scanAllTokens();
  const approvals = await scanAllApprovals();
  const poll = await pollTransfers();
  return {
    tokens: tokens.length,
    approvals: approvals.length,
    newTransfers: poll.newTransfers.length,
    errors: poll.errors,
  };
}

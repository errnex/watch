import { deadlineIn, remainingMs } from "./async";
import { scanAllApprovals } from "./approvals/scan";
import { pollTransfers } from "./transfers/poll";
import { scanAllTokens } from "./tokens/scan";
import { flushRpcHealth } from "./rpc/failover";
import { readStore } from "./store";

export async function runFullScan() {
  const deadline = deadlineIn(50_000);
  const errors: string[] = [];

  let tokens = (await readStore()).tokens;
  try {
    tokens = await scanAllTokens(Math.min(22_000, remainingMs(deadline)));
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Token scan failed");
  }

  let approvals = (await readStore()).approvals;
  if (remainingMs(deadline) > 4_000) {
    try {
      approvals = await scanAllApprovals(Math.min(18_000, remainingMs(deadline) - 4_000));
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Approval scan failed");
    }
  } else {
    errors.push("Approval scan skipped to stay within the serverless time budget");
  }

  let newTransfers = 0;
  if (remainingMs(deadline) > 3_000) {
    try {
      const poll = await pollTransfers(deadline);
      newTransfers = poll.newTransfers.length;
      errors.push(...poll.errors);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Transfer poll failed");
    }
  } else {
    errors.push("Transfer poll skipped to stay within the serverless time budget");
  }

  await flushRpcHealth();
  return {
    tokens: tokens.length,
    approvals: approvals.length,
    newTransfers,
    errors,
  };
}

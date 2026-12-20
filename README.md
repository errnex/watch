# Wallet Watch

Watch-only **EVM + Solana** wallet tracker and security dashboard. It uses public addresses only: no login, no password gate, and no seed phrase or private key input anywhere.

The same shared store powers the web UI and Discord slash commands, so both stay in sync.

## Features

- Add, label, edit, and remove public EVM (`0x…`) and Solana (base58) addresses with format/checksum validation
- Free public RPC failover for Ethereum, Base, Arbitrum, Optimism, BNB Chain, Polygon, Avalanche, and Solana
- All-tokens viewer that keeps unverified, spam, and scam tokens visible, with `VERIFIED` / `UNVERIFIED` / `SUSPICIOUS / SCAM` badges
- On-chain approval / SPL delegate scanner with revoke recommendations
- Incoming and outgoing transfer polling, live activity feed, and Discord alerts
- Discord HTTP interactions slash commands that run on Vercel with no always-on bot process
- Local JSON store for development, Upstash Redis / Vercel KV for production

## Local development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). With no Redis variables set, the app writes to `.data/store.json`.

Useful scripts:

```bash
npm test
npm run typecheck
npm run lint
npm run build
npm run discord:register
```

## 1. Deploy to Vercel and connect free Redis

1. Push this repository to GitHub and import it in [Vercel](https://vercel.com/new).
2. Create a free [Upstash Redis](https://console.upstash.com/) database, or add the Vercel KV / Upstash integration from the Vercel Marketplace.
3. In the Vercel project, set:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
   - or the aliases `KV_REST_API_URL` and `KV_REST_API_TOKEN`
4. Optionally set `CRON_SECRET` so `/api/cron/poll` requires `Authorization: Bearer <CRON_SECRET>` or `?secret=<CRON_SECRET>`.
5. Deploy.

Redis is required on Vercel because the serverless filesystem is ephemeral. Locally, leaving Redis unset is enough.

`vercel.json` registers a daily Hobby-safe cron for `/api/cron/poll`. For near-real-time alerts, use the 1-minute external poller in section 3.

## 2. Discord webhook, interactions endpoint, and slash commands

### Transfer alerts

1. In your Discord server: **Channel settings → Integrations → Webhooks → New Webhook**.
2. Copy the webhook URL into Vercel as `DISCORD_WEBHOOK_URL`.
3. Alternatively set `DISCORD_BOT_TOKEN` and `DISCORD_CHANNEL_ID` to post through the Discord Bot REST API.

Each alert embed includes direction (`IN` / `OUT`), chain, wallet label and short address, token symbol and contract/mint, amount, verified/scam badge, and an explorer link.

### Slash commands (serverless)

1. Create an application at [Discord Developer Portal](https://discord.com/developers/applications).
2. Copy **Public Key** into `DISCORD_PUBLIC_KEY`.
3. Copy **Application ID** into `DISCORD_APPLICATION_ID` and create a bot token for `DISCORD_BOT_TOKEN`.
4. Set **Interactions Endpoint URL** to:

   ```text
   https://YOUR-APP.vercel.app/api/discord/interactions
   ```

   Discord will send a signed `PING`. The route verifies Ed25519 signatures with `DISCORD_PUBLIC_KEY`.
5. Invite the bot with the `applications.commands` scope.
6. Register commands from your machine:

   ```bash
   export DISCORD_APPLICATION_ID=...
   export DISCORD_BOT_TOKEN=...
   npm run discord:register
   ```

Commands:

| Command | Purpose |
| --- | --- |
| `/wallets` | List tracked wallets (label, chain type, address) |
| `/add` | Add a watch-only EVM or Solana wallet (`address`, optional `label`) |
| `/remove` | Remove by address or label (`target`) |
| `/balances` | Token summary, including suspicious/scam count |
| `/approvals` | Active/suspicious on-chain approvals and revoke links |
| `/rpc` | Free RPC failover health across chains |

## 3. Free 1-minute polling on Vercel Hobby

Vercel Hobby cron jobs can run only once per day. `vercel.json` therefore uses a daily schedule so deploys succeed. For near-real-time transfer alerts:

1. Create a free job at [cron-job.org](https://cron-job.org).
2. Set the URL to:

   ```text
   https://YOUR-APP.vercel.app/api/cron/poll
   ```

   If `CRON_SECRET` is set, use:

   ```text
   https://YOUR-APP.vercel.app/api/cron/poll?secret=YOUR_CRON_SECRET
   ```

3. Schedule it every 1 minute.
4. You can still click **Scan Now** in the dashboard for an immediate poll.

On Vercel Pro you can change the `vercel.json` cron to `* * * * *` if you prefer Vercel Cron over cron-job.org.

The first poll for a wallet/chain writes a checkpoint and does not backfill historical transfers. Later polls record new native, ERC-20, and SPL movements, including unverified tokens.

Idle 1-minute polling is sized for the Upstash Redis Free plan (500,000 commands/month). Each poll does one `GET` of `wallet-watch:store`. It writes only when a new transfer is found, a checkpoint is missing, or the last checkpoint save is older than 15 minutes. RPC health stays in memory and is not written back to Redis. With no new transfers, that is about 1,920 Redis commands/day (about 57,600/month). Reads such as `GET /api/wallets` and Discord `/wallets` use one `GET` with no lock. If Redis returns a plan or quota error, the dashboard and slash commands show a short explanation instead of the raw Upstash command dump.

## Dashboard pages

- **Wallets** — add, edit, and remove watch-only addresses
- **All Tokens** — native + token balances across enabled chains, default filter `All`
- **Approvals** — ERC-20 / NFT / Permit2 allowances and Solana delegates, with Revoke.cash links
- **Activity** — live transfer feed
- **RPC & Discord** — per-chain health, live checks, custom RPCs, chain toggles, Discord setup notes

Approvals only cover **on-chain** contract allowances and token delegates. A browser wallet “Connect” session is local to the extension and is not visible on-chain.

## RPC failover

Each chain has a curated free RPC pool. Requests time out, then immediately rotate on network errors, timeouts, HTTP 429/5xx, or JSON-RPC errors. The health panel tracks `healthy`, `degraded`, and `down`, plus latency, last error, and cooldown.

You can add custom RPC URLs or disable a chain from **RPC & Discord**.

## Token and approval sources

The app prefers free, no-key endpoints:

- EVM native and contract reads through the RPC failover pool
- Ethplorer, Routescan, and Blockscout-compatible explorers when they respond
- Solana `getTokenAccountsByOwner` for Token Program and Token-2022
- GoPlus token/approval/address security APIs
- RugCheck and Jupiter metadata for Solana mints

If an indexer is blocked or rate-limited, the scanner falls back to RPC log discovery and on-chain balance reads.

## Security notes

- Watch-only: the app never asks for a seed phrase or private key
- Revoke buttons open Revoke.cash (EVM) or Solana explorer/wallet guidance; this dashboard cannot sign transactions
- Treat `CRON_SECRET`, Discord tokens, and Redis credentials as secrets

## Environment variables

See [`.env.example`](.env.example).

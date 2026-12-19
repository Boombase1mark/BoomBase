# BOOMBASE on Vercel

**Decision — use a private staging deployment with test data first.** The current app needs production configuration and code fixes before handling customer accounts or money. This is a source review of the local project, including the app routes, wallet code, Prisma, seed script, package scripts and deployment files. No live Vercel settings, production database or real transfers were tested.

## 1. Core production settings

In Vercel, select the project, open Settings → Environment Variables and choose Production. Replace the illustrative hostname below with the single domain users actually visit. Redirect other hostnames to it before connecting a wallet. Use a separate database, secret and stable domain for Preview. [Vercel requires a new deployment after environment changes](https://vercel.com/docs/environment-variables).

| Variable | Example or source | Function |
| --- | --- | --- |
| `DATABASE_URL` | Managed PostgreSQL connection string with TLS, preferably pooled for runtime | Prisma and Better Auth use this for users, sessions, balances, orders, withdrawals, deposits and audit data. Private. |
| `BETTER_AUTH_SECRET` | Fresh random secret, at least 32 characters | Protects authentication state for admin and wallet sessions. Keep stable across builds. Private. `AUTH_SECRET` is a fallback. [Better Auth setup](https://www.better-auth.com/docs/installation) |
| `BETTER_AUTH_URL` | `https://app.example.com` | Gives Better Auth a stable base for authentication requests and redirects. |
| `NEXT_PUBLIC_URL` | `https://app.example.com` | Sets the trusted origin in the app's auth configuration. Also serves as the seed URL fallback. |
| `NEXT_PUBLIC_SIWE_DOMAIN` | `app.example.com` | Hostname for Sign-In with Ethereum. Match the browser hostname exactly. Omit protocol, path, port and slash. |
| `NEXT_PUBLIC_PROJECT_ID` | WalletConnect / Reown project ID, 32 hexadecimal characters | Enables the full wallet list and QR pairing. Invalid or absent IDs leave injected wallets and Coinbase Wallet. Check the project's allowed origins. |

The local file contains a local database URL, local Better Auth URL, a secret and a correctly formatted wallet project ID. It lacks both public origin settings. Verify project ownership before reusing the ID. Never upload the local database directory or copy the development secret. Remove the hardcoded localhost trusted origin in production. See `src/lib/auth-server.js`, `src/hooks/useSIWE.js`, `src/lib/wagmi-config.js` and `src/lib/prisma.js`.

## 2. Database and deployment

- `DATABASE_URL_UNPOOLED` is an optional private fallback for the shared Prisma client. Better Auth and the Prisma schema still use `DATABASE_URL`. The names `DATABASE_URL_DIRECT`, `DIRECT_URL` and `DATABASE_URL_POOLER` do not automatically configure this project.
- Select the Next.js preset at the repository root. Use Node.js 22.x as a staging baseline, npm with a consistent lockfile, and `npm run build`. The repo also contains a pnpm lockfile. Resolve the package manager choice before deployment. The existing deploy script targets Netlify. [Vercel Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
- Installation runs `prisma generate`. It does not apply the eight existing migrations or copy local data. Test `npx prisma migrate deploy` on an empty staging database, then run it through a controlled production release. Supply the provider's direct URL as `DATABASE_URL` for that migration process if required. Back up and check migration history first for existing databases. [Prisma deployment guide](https://www.prisma.io/docs/orm/prisma-client/deployment/serverless/deploy-to-vercel)
- The development PostgreSQL startup script runs only before local development. Vercel needs a reachable managed instance. A new database starts without your local admin, accounts or history.

## 3. Wallet balances and prices

Dedicated read-only RPC URLs are recommended for reliable registration. Keep URLs containing API keys server-side. If omitted, the wallet snapshot uses the chain's default public provider.

| Network | Private RPC variable | Server-side stablecoin contract overrides |
| --- | --- | --- |
| Ethereum | `WALLET_RPC_1` | `NEXT_PUBLIC_USDT_CONTRACT_ADDRESS_1`, `NEXT_PUBLIC_USDC_CONTRACT_ADDRESS_1` |
| Optimism | `WALLET_RPC_10` | `NEXT_PUBLIC_USDT_CONTRACT_ADDRESS_10`, `NEXT_PUBLIC_USDC_CONTRACT_ADDRESS_10` |
| Polygon | `WALLET_RPC_137` | `NEXT_PUBLIC_USDT_CONTRACT_ADDRESS_137`, `NEXT_PUBLIC_USDC_CONTRACT_ADDRESS_137` |
| Arbitrum | `WALLET_RPC_42161` | `NEXT_PUBLIC_USDT_CONTRACT_ADDRESS_42161`, `NEXT_PUBLIC_USDC_CONTRACT_ADDRESS_42161` |
| Base | `WALLET_RPC_8453` | `NEXT_PUBLIC_USDT_CONTRACT_ADDRESS_8453`, `NEXT_PUBLIC_USDC_CONTRACT_ADDRESS_8453` |

Only Ethereum has built-in stablecoin contracts. Configure verified token contracts for each supported asset on each other network. An unconfigured token contributes zero. The generic `NEXT_PUBLIC_USDT_CONTRACT_ADDRESS` and `NEXT_PUBLIC_USDC_CONTRACT_ADDRESS` fallbacks can apply across chains, so avoid using one address for every network. WETH follows the same naming convention but is excluded from opening credit. Receiving addresses and token contracts serve different purposes.

The first registration values the connected chain's native asset and configured USDT and USDC. It creates database trading credit without transferring assets. The withdrawal calculation excludes the original credit. Review the funding of any profits before launch. Server prices use hardcoded public CoinGecko URLs. There is no required pricing API key. Public service limits can interrupt opening balances and order pricing. See `src/lib/wallet-snapshot.js`, `src/lib/opening-credit.js` and `src/lib/price-service.js`.

The token resolver builds variable names dynamically. Server lookups work, but [Next.js does not inline dynamic browser lookups](https://nextjs.org/docs/app/guides/environment-variables). Fix the browser configuration or serve a validated public token map before relying on multi-chain browser reads.

## 4. One-time administrator and deposit setup

Use a protected, one-time job with the correct database and deployed auth origin. The seed script calls a running application. Do not run it on every build. Review its deposit defaults and existing user ownership first.

| Seed variable | Purpose |
| --- | --- |
| `ADMIN_EMAIL` | Explicitly choose a verified operator email. The fallback uses the old brand. Existing users with this email are promoted, so verify ownership before running. |
| `ADMIN_PASSWORD` | Unique strong initial password for a new administrator. Does not reset an existing account. Remove from the job after setup. |
| `ADMIN_USERNAME` | Optional login name, defaults to `admin`. |
| `ADMIN_WALLET` | Optional public Ethereum address attached to a newly created admin. Never enter a private key. |
| `SEED_BASE_URL` | Optional override for the sign-up endpoint origin. Defaults to `NEXT_PUBLIC_URL`, then localhost. |

The command `npm run seed` also overwrites five deposit rows. It substitutes hardcoded destinations if variables are missing. Remove those defaults or separate admin creation from deposits before use.

| Receiving address | Current behavior |
| --- | --- |
| `NEXT_PUBLIC_BTC_ADDRESS` | Bitcoin seed and fallback |
| `NEXT_PUBLIC_ETH_ADDRESS` | Ethereum seed and fallback. Also reused for USDC in the fallback and BNB in the initial UI. |
| `NEXT_PUBLIC_USDT_ADDRESS` | Seed labels it Ethereum, while the API fallback labels it Tron. Resolve this discrepancy before accepting funds. |
| `NEXT_PUBLIC_BNB_ADDRESS` | BNB on BSC in the seed |
| `NEXT_PUBLIC_SOL_ADDRESS` | Solana in the seed |

Active database rows take precedence. Adding or changing variables does not update existing rows automatically. USDC has no separate seeded row. Verify every displayed destination and network, including when rows are inactive. See `prisma/seed.js` and `src/app/api/deposit-addresses/route.js`.

## 5. Optional integrations — leave disabled until reviewed

| Variable | Function and limitation |
| --- | --- |
| `CRON_SECRET` | Protects scheduled admin decisions. The handler expects POST and a custom header. [Vercel Cron](https://vercel.com/docs/cron-jobs) uses GET and [bearer authentication](https://vercel.com/docs/cron-jobs/manage-cron-jobs). There is no Vercel schedule in the repo. A secret alone schedules nothing. The handler only finalizes expired trades with an existing admin decision. |
| `COINBASE_COMMERCE_API_KEY` | Creates Coinbase Commerce charges. |
| `COINBASE_COMMERCE_WEBHOOK_SECRET` | Verifies signatures at the dedicated Coinbase webhook. The separate `COINBASE_WEBHOOK_SECRET` reference is in unfinished legacy code. Review credit validation and duplicate delivery handling before enabling. |
| `NEXT_PUBLIC_BASE_URL` | Coinbase success and cancellation redirect origin. The target pages are missing. |
| `BITCOIN_PRIVATE_KEY`, `BLOCKCYPHER_TOKEN` | Bitcoin transaction signing and BlockCypher API access. Leave unset. |
| `BITGO_API_KEY`, `BITGO_WALLET_ID`, `BITGO_PASSPHRASE` | BitGo API access, wallet selection and signing authorization. Leave unset. |

Never publish secrets under `NEXT_PUBLIC_*`. Ignore the legacy public Coinbase, BitGo and BlockCypher credential names in `src/lib/bitcoin-transactions.js`. The debug-only `NEXT_PUBLIC_*_DEPOSIT_ADDRESS` names and `PROJECT_ID` do not configure the active portfolio or wallet chooser. Leave `NEXT_PUBLIC_ENABLE_LOGS` off. The generic CoinGecko and BlockCypher URL and network settings in `src/lib/config.js` do not control the hardcoded core providers. Let Next.js set `NODE_ENV`.

## 6. Release blockers and staging checks

**Admin login on HTTPS** — `src/middleware.js` checks only `better-auth.session_token`. The installed Better Auth cookie implementation prefixes the name with `__Secure-` when the base URL uses HTTPS. This can redirect an authenticated administrator back to sign-in. Use the library's cookie helper for routing and verify the session and administrator role server-side. Test the final HTTPS hostname without weakening secure cookie settings.

1. Upgrade Next.js 15.3.8 to a currently patched release and recheck dependencies. The pinned version falls within the [affected range in Vercel's security advisory](https://vercel.com/changelog/next-js-may-2026-security-release).
2. Restrict user listings, account changes and trade history to authorized callers. The current users and trades route handlers expose account data without adequate access checks.
3. Disable or secure the separate legacy trade resolution handler. It can change balances without the admin check and supports random outcomes. The admin UI uses a different handler. Ensure a single authorized, auditable settlement process and disclose how outcomes are determined.
4. Disable unprotected Bitcoin and BitGo routes before any real signing credentials are introduced. Fix the Coinbase flow and deposit network mismatch. Review the schema's default 1,000 balance for accounts created outside wallet registration.
5. In private staging, test clean installation, production build, migrations, admin access, mobile wallet signature and QR pairing, session persistence, network-specific balances, rejection of unauthorized requests, and duplicate settlement prevention. Use test accounts without real funds. Promote only after these checks pass.

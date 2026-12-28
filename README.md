# LatticeKeep App

[![CI](https://github.com/LatticeKeep/latticekeep-app/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/LatticeKeep/latticekeep-app/actions/workflows/ci.yml)
[![Deploy](https://github.com/LatticeKeep/latticekeep-app/actions/workflows/deploy-vercel.yml/badge.svg?branch=main)](https://github.com/LatticeKeep/latticekeep-app/actions/workflows/deploy-vercel.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Post-quantum multi-signature vault manager for Stellar Protocol 30 (CAP-87). Web dashboard for deploying, managing, and monitoring hybrid Ed25519 + ML-DSA smart accounts on Soroban.

**[Live App](https://latticekeep-app-gamma.vercel.app)** · **[Docs Portal](https://latticekeep-docs.vercel.app)** · **[SDK API Reference](https://latticekeep-docs.vercel.app/api/)** · **[Contracts Repo](https://github.com/LatticeKeep/latticekeep-contracts)** · **[SDK Repo](https://github.com/LatticeKeep/latticekeep-sdk)**

---

## Architecture

```mermaid
graph TD
    subgraph "Browser"
        F[Freighter Wallet — Ed25519]
        K[ML-DSA Key Manager — in-browser lattice keys]
        VIS["VaultFlowVisualizer — 3-zone SVG"]
    end
    subgraph "Next.js App (this repo)"
        PAGES[Dashboard Pages]
        API[API Routes]
        DB[(Neon Postgres + Drizzle)]
    end
    subgraph "Stellar Testnet"
        RPC[Soroban RPC]
        HV[hybrid-vault Contract]
        MV[mldsa-verifier Contract]
    end

    F --> PAGES
    K --> PAGES
    PAGES --> API
    API --> DB
    API -->|simulateTransaction| RPC
    RPC --> HV
    HV -->|"cross-contract verify()"| MV
```

## Features

- **Interactive Flow Visualizer** (`<VaultFlowVisualizer/>`) — SVG-based 3-zone protocol diagram with Explorer, Live Trace, and Scenario Stepper modes
- **Vault Deployer** — Deploy new hybrid vaults with configurable signers, auth modes, and spending policies *(disabled pending authentication)*
- **Proposal Composer** — Create governance proposals on-chain *(disabled pending authentication)*
- **Proposal Signing** — Sign proposals with Ed25519 (via Freighter) or ML-DSA (browser-generated keys), with server-side cryptographic verification
- **Two-Pass Simulator** — Accurate fee estimation including ML-DSA `__check_auth` CPU cost *(disabled pending authentication)*
- **Timelocked Governance** — Proposal lifecycle with timelock enforcement and grace periods
- **Live On-Chain State** — Real-time signers, policies, spend usage, timelock, and recovery views from Soroban RPC
- **Event Indexer** — Background sync of Soroban contract events with RPC retention window handling
- **Spending Policies** — Per-asset limits, time windows, and address allowlists
- **Wallet Integration** — Freighter browser extension and demo keypair support
- **ML-DSA Key Management** — In-browser generation of ML-DSA-44/65/87 keypairs with encrypted keystore export/import

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 15 (App Router) |
| Language | TypeScript (strict, `noUncheckedIndexedAccess`) |
| Blockchain | Stellar Soroban (Testnet, Protocol 30) |
| SDK | `@latticekeep/sdk` |
| Crypto | `@noble/post-quantum` (ML-DSA), `@stellar/stellar-sdk` v17 (Ed25519) |
| Database | PostgreSQL via Neon serverless + Drizzle ORM |
| Styling | Tailwind CSS with custom `lattice-*` theme |
| Testing | Vitest (195 tests) |
| CI/CD | GitHub Actions + Vercel |

## API Routes

| Route | Method | Status | Description |
|-------|--------|--------|------------|
| `/api/health` | GET | Active | Health check (DB connectivity, config status) |
| `/api/vaults` | GET | Active | List registered vaults |
| `/api/vaults` | POST | **Disabled** | Vault registration — disabled pending authentication |
| `/api/vaults/[id]` | GET | Active | Vault details with on-chain state |
| `/api/vaults/[id]/sync` | POST | **Disabled** | Manual event sync — disabled pending authentication |
| `/api/vaults/[id]/events` | GET | Active | Indexed contract events |
| `/api/vaults/[id]/proposals` | GET | Active | Proposals for a vault |
| `/api/vaults/[id]/proposals` | POST | **Disabled** | Proposal creation — disabled pending authentication |
| `/api/proposals/[id]` | GET | Active | Proposal details (rate-limited RPC expiration check) |
| `/api/proposals/[id]` | PATCH | Active | Verify on-chain transaction status (rate-limited) |
| `/api/proposals/[id]/signatures` | GET | Active | List proposal signatures |
| `/api/proposals/[id]/signatures` | POST | Active | Submit cryptographically verified signature (rate-limited) |
| `/api/proposals/[id]/simulate` | POST | **Disabled** | Two-pass simulation — disabled pending authentication |
| `/api/cron/sync` | GET | Active | Cron-triggered event sync (requires `CRON_SECRET` Bearer token) |

> **Note:** Four POST operations (vault registration, proposal creation, manual sync, simulation) are deliberately disabled because no general authentication or authorization system exists. These endpoints return 403. The dashboard UI shows these operations as unavailable with an explanatory notice. See [SECURITY.md](SECURITY.md) for details.

## Database Schema (Drizzle + Neon Postgres)

| Table | Key Columns |
|-------|------------|
| `vaults` | `contract_id` (PK), `label`, `verifier_id`, `network`, `last_indexed_ledger` |
| `proposals` | `id` (UUID), `vault_id` (FK), `action`, `status`, `submitted_tx_hash` |
| `partial_signatures` | `id` (UUID), `proposal_id` (FK), `signer_id`, `kind`, `signature` |
| `indexed_events` | `id` (UUID), `vault_id` (FK), `ledger`, `event_type`, `data` |

---

## Quick Start

```bash
# Install dependencies
npm install

# Copy environment template
cp .env.example .env.local

# Configure your environment variables (see below)

# Push database schema
npx drizzle-kit push

# Start development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment Variables

Reference `.env.example` for the full template:

| Variable | Required | Description |
|----------|----------|------------|
| `NEXT_PUBLIC_STELLAR_RPC_URL` | No | Soroban RPC (default: `https://soroban-testnet.stellar.org`) |
| `NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE` | No | Network passphrase (default: `Test SDF Network ; September 2015`) |
| `NEXT_PUBLIC_VERIFIER_CONTRACT_ID` | No | Deployed `mldsa-verifier` contract |
| `NEXT_PUBLIC_VAULT_WASM_HASH` | No | `hybrid-vault` Wasm hash for deployer |
| `NEXT_PUBLIC_MLDSA_CONTEXT` | No | FIPS 204 context string (default: `latticekeep-mldsa-v1`) |
| `DATABASE_URL` | Yes | Neon Postgres connection string |
| `CRON_SECRET` | Yes | Secret for `/api/cron/sync` endpoint |

## Development

```bash
npm run dev        # Development server (port 3000)
npm run typecheck  # TypeScript strict checking
npm run lint       # ESLint
npm test           # 195 tests (Vitest)
npm run build      # Production build
```

All four checks must pass before committing:

```bash
npm run typecheck && npm run lint && npm test && npm run build
```

## Database Schema Rollout

This project uses **`drizzle-kit push`** (schema-first, no migration journal). The SQL files in `drizzle/` are reference snapshots.

### New installation

```bash
npx drizzle-kit push
```

This creates all tables (`vaults`, `proposals`, `partial_signatures`, `indexed_events`, `rate_limits`) from the Drizzle schema.

### Existing installation (adding `rate_limits`)

If your database already has the core tables but is missing `rate_limits`, apply the security migration manually:

```bash
psql "$DATABASE_URL" -f drizzle/0001_security.sql
```

Or run `npx drizzle-kit push`, which reconciles the live schema with the Drizzle definitions and adds missing tables.

### Rate-limits table cleanup

The `rate_limits` table grows one row per `(resource, identifier)` pair. Identifiers are derived from contract IDs (user-supplied, but validated to 56-char Stellar format). To prevent unbounded growth, schedule periodic cleanup of stale entries:

```sql
DELETE FROM rate_limits WHERE last_action_at < NOW() - interval '7 days';
```

Run this via a cron job or database-level scheduled task (e.g., `pg_cron`).

## Deployment ($0 Vercel Hobby + Neon Free Tier)

1. Create a [Neon](https://neon.tech) database (free tier)
2. Import the repo on [Vercel](https://vercel.com) (Hobby plan, $0)
3. Set environment variables in Vercel dashboard (see table above)
4. Vercel builds and deploys on push to `main`
5. Set up a Vercel Cron to call `/api/cron/sync` for event indexing

## Dashboard Pages

| Path | Description |
|------|------------|
| `/` | Landing page with protocol overview |
| `/dashboard/deploy` | Deploy new hybrid vaults |
| `/dashboard/vaults` | List and manage registered vaults |
| `/dashboard/vaults/[id]` | Vault detail with signers, policies, spend usage, proposals, events |
| `/dashboard/proposals/[id]` | Proposal signing, simulation, and submission |

---

## Security

See [SECURITY.md](SECURITY.md) for the security policy, threat model, and vulnerability reporting.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Maintainer & Contact

- **Maintainer:** [@Mayorjeff](https://github.com/Mayorjeff)
- **Issues & Discussions:** [GitHub Issues](https://github.com/LatticeKeep/latticekeep-app/issues)
- **Security Reports:** [Private Vulnerability Reporting](https://github.com/LatticeKeep/latticekeep-app/security/advisories/new) — see [SECURITY.md](SECURITY.md)

## License

MIT

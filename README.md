# LatticeKeep

Post-quantum multi-signature vault manager for Stellar, implementing CAP-87 hybrid authentication with Ed25519 and ML-DSA signatures.

## Overview

LatticeKeep is a Next.js application that provides a web interface for managing Stellar smart wallets (vaults) protected by hybrid post-quantum cryptography. It combines classical Ed25519 signatures with lattice-based ML-DSA signatures to provide quantum-resistant security for on-chain assets.

### Key Features

- **Hybrid Authentication** -- Ed25519 + ML-DSA multi-signature vaults via CAP-87
- **Interactive Flow Visualizer** -- SVG-based 3-zone protocol diagram with Explorer, Live Trace, and Scenario Stepper modes
- **Wallet Integration** -- Freighter browser extension and demo keypair support
- **ML-DSA Key Management** -- In-browser generation of ML-DSA-44/65/87 keypairs with encrypted keystore export/import
- **Proposal Lifecycle** -- Create, sign (Ed25519 + ML-DSA), simulate (two-pass), and submit proposals on-chain
- **Live On-Chain State** -- Real-time signers, policies, spend usage, timelock, and recovery views from Soroban RPC
- **Event Indexing** -- Background sync of contract events with RPC retention window handling
- **Spending Policies** -- Per-asset limits, time windows, and address allowlists

## Tech Stack

- **Framework**: Next.js 15 (App Router)
- **Language**: TypeScript (strict, noUncheckedIndexedAccess)
- **Blockchain**: Stellar Soroban (Testnet)
- **SDK**: `@latticekeep/sdk` -- custom SDK for vault and verifier contract interactions
- **Crypto**: `@noble/post-quantum` (ML-DSA), `@stellar/stellar-sdk` v17 (Ed25519)
- **Database**: PostgreSQL via Neon serverless + Drizzle ORM
- **Styling**: Tailwind CSS with custom lattice-* theme
- **Testing**: Vitest
- **CI/CD**: GitHub Actions + Vercel

## Quick Start

```bash
# Install dependencies
npm install

# Copy environment template
cp .env.example .env.local

# Configure your environment variables:
# - DATABASE_URL (Neon PostgreSQL)
# - STELLAR_RPC_URL (defaults to Testnet)

# Start development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to see the application.

## Architecture

```
Browser
  |
  +-- Freighter Wallet (Ed25519 signing)
  +-- ML-DSA Key Manager (in-memory lattice keys)
  |
  +-- Next.js App
        |
        +-- /dashboard/deploy    -- Deploy new vaults
        +-- /dashboard/vaults    -- List and manage vaults
        +-- /dashboard/vaults/[id]  -- Vault detail with on-chain tabs
        +-- /dashboard/proposals/[id] -- Proposal signing and submission
        |
        +-- /api/health          -- Health check
        +-- /api/vaults          -- Vault CRUD
        +-- /api/vaults/[id]/sync -- Event indexing trigger
        +-- /api/proposals/[id]/simulate -- Two-pass simulation
        |
        +-- Soroban RPC (Testnet)
              |
              +-- Vault Contract (WASM)
              +-- ML-DSA Verifier Contract
```

### Three-Zone Protocol Flow

1. **Client Zone** -- Key generation, transaction building, Ed25519 and ML-DSA signing
2. **Soroban Zone** -- Contract execution, auth entry validation, state changes
3. **Verification Zone** -- ML-DSA signature verification via dedicated verifier contract

## Development

```bash
npm run dev        # Development server
npm run typecheck  # TypeScript checking
npm run lint       # ESLint
npm test           # Unit tests
npm run build      # Production build
```

All four checks must pass before committing:

```bash
npm run typecheck && npm run lint && npm test && npm run build
```

## Testnet Notice

This application is designed for the Stellar Testnet only. It has not been audited for production use. Do not use it with real funds. The ML-DSA implementation via `@noble/post-quantum` is experimental.

## License

See [LICENSE](./LICENSE) for details.

## Security

See [SECURITY.md](./SECURITY.md) for the security policy and vulnerability reporting.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for development setup and guidelines.

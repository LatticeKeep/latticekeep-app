# Contributing to LatticeKeep

Thank you for your interest in contributing to LatticeKeep.

## Getting Started

### Prerequisites

- Node.js 20+
- npm 10+
- A Stellar Testnet account (use the in-app Friendbot faucet)

### Setup

```bash
git clone https://github.com/LatticeKeep/latticekeep-app.git
cd latticekeep-app
npm install
cp .env.example .env.local
# Fill in your environment variables
npm run dev
```

### Environment Variables

See `.env.example` for the required configuration. At minimum you need:

- `DATABASE_URL` - Neon PostgreSQL connection string
- `STELLAR_RPC_URL` - Soroban RPC endpoint (defaults to Testnet)

## Development Workflow

### Commands

```bash
npm run dev        # Start development server
npm run typecheck  # TypeScript type checking
npm run lint       # ESLint
npm test           # Vitest unit tests
npm run build      # Production build
```

### Before Submitting a PR

Run all checks and ensure they pass:

```bash
npm run typecheck && npm run lint && npm test && npm run build
```

### Code Standards

- Zero `any` types
- Zero `@ts-ignore` directives
- No mock transaction hashes -- use real Soroban RPC calls
- Never send private keys to API endpoints
- Use Soroban RPC only (no Horizon API calls)
- Follow existing file structure and naming conventions

### Project Structure

```
src/
  app/              # Next.js App Router pages and API routes
    api/            # Server-side API routes
    dashboard/      # Dashboard pages (vaults, proposals, deploy)
  components/       # React components
    layout/         # Layout components (TestnetBanner)
    visualizer/     # VaultFlowVisualizer and flow data
    vault/          # Vault-specific components (tabs, composer, actions)
    wallet/         # Wallet provider, bar, ML-DSA key manager
    ui/             # Shared UI components
  lib/              # Shared utilities
    db/             # Drizzle ORM schema, queries, connection
  __tests__/        # Vitest test files
```

### Testing

Write tests for new utility functions and state logic. Test files go in `src/__tests__/` with the `.test.ts` extension.

```bash
npm test                    # Run all tests
npm test -- --watch         # Watch mode
npm test -- flow-state      # Run specific test file
```

## Reporting Issues

Use GitHub Issues to report bugs or request features. For security vulnerabilities, see [SECURITY.md](./SECURITY.md).

# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| 0.1.x   | Yes       |

## Reporting a Vulnerability

If you discover a security vulnerability in LatticeKeep, please report it responsibly.

**Do NOT open a public GitHub issue for security vulnerabilities.**

Use [GitHub Private Vulnerability Reporting](https://github.com/LatticeKeep/latticekeep-app/security/advisories/new) to file a confidential advisory. Include:

1. A description of the vulnerability
2. Steps to reproduce the issue
3. The potential impact
4. Any suggested fixes (optional)

**Maintainer:** [@Mayorjeff](https://github.com/Mayorjeff)

We will acknowledge receipt within 48 hours and aim to provide a fix within 7 days for critical issues.

## Security Considerations

### Deployment and Audit Status

LatticeKeep v0.1.x is currently deployed on the Stellar Testnet (Protocol 30 / CAP-87). The application, SDK, and contracts have not undergone a third-party security audit.

### Key Management

- ML-DSA private keys are generated and stored in browser memory only
- Private keys are never sent to any API endpoint or stored in the database
- Encrypted keystores use AES-256-GCM via the Web Crypto API
- The `@noble/post-quantum` library used for ML-DSA operations is experimental

### Authentication Model

LatticeKeep implements CAP-87 hybrid post-quantum authentication:

- Ed25519 signatures via Freighter wallet or demo keypairs
- ML-DSA-44/65/87 signatures via in-browser key generation
- Hybrid auth requires both Ed25519 and ML-DSA signatures to meet vault thresholds

### On-Chain Operations

- All transactions are simulated before submission
- Two-pass simulation validates both Ed25519 and ML-DSA auth entries
- Contract errors are parsed and displayed with human-readable descriptions
- Transaction envelopes are built client-side and signed locally

### Database

- PostgreSQL via Neon serverless
- No private keys or passwords are stored
- Only public identifiers, proposal metadata, and partial signatures (public data) are persisted

### API Security Controls (v0.1.x)

**Signature verification** — Submitted partial signatures are cryptographically verified server-side (Ed25519 and ML-DSA) against the proposal's payload hash and the vault's on-chain signer list before storage. Signature data is redacted from GET responses.

**Proposal status transitions** — Server enforces a strict state machine (`collecting`→`submitted`|`expired`, `ready`→`submitted`|`expired`, `submitted`→`failed`). Transition to `submitted` requires a valid txHash verified on-chain (SUCCESS status + contract invocation matching the proposal's vault).

**Vault registration** — On-chain contract existence is verified via `getConfig()` before a vault is recorded. Duplicate registrations are rejected.

**Request protection** — All write endpoints validate request bodies with Zod schemas via a 64 KiB body-size guard.

**Sync endpoint** — Per-vault rate limit (30s cooldown) and per-vault concurrency lock prevent abuse and duplicate work.

**Simulation endpoint** — Validates request body, rejects simulation for proposals in terminal states (`submitted`/`failed`/`expired`), enforces per-proposal rate limit (5s cooldown). Note: simulation writes to the database (`lastSimJson` column) — this is intentional for caching, not a side-effect bug.

### Known Limitations

- **No authentication/authorization layer.** API routes are unauthenticated. Any caller who knows a proposal ID can add signatures, trigger simulations, or mark proposals. A future release should add wallet-based session auth.
- **In-memory rate limits.** Sync and simulation rate limits use in-process `Map`/`Set` state. They reset on serverless cold starts and do not synchronize across instances. Persistent rate limiting requires external state (Redis or similar).
- **Contract invocation check is best-effort.** The `extractInvokedContractId` helper parses the transaction envelope to verify the invoked contract matches the vault. If the envelope format is unexpected (e.g., wrapped in a fee-bump), the check is skipped rather than failing. A transaction with no extractable contract ID is accepted if its status is SUCCESS.
- **No signature replay protection across proposals.** A valid signature for one proposal's payload hash is rejected if submitted against a different proposal (different payload hash), but the system does not track consumed signatures.
- **Testnet only.** The RPC server is initialized with `allowMainnet: false`. Never deploy against Mainnet without a full audit.
- **No third-party audit.** All cryptographic verification, XDR parsing, and state management code is unaudited.

### Dependencies

Key security-relevant dependencies:

- `@stellar/stellar-sdk` v17 - Official Stellar SDK
- `@stellar/freighter-api` - Freighter wallet integration
- `@noble/post-quantum` - ML-DSA implementation (not constant-time, not independently audited)
- `@latticekeep/sdk` - Custom SDK wrapping Soroban contract interactions

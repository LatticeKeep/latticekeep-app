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

**Proposal transaction verification (fail closed)** — Transition to `submitted` or `failed` requires a valid txHash verified on-chain. The server fetches the transaction from Soroban RPC, requires the envelope to be present and parseable, verifies the envelope type (V1 and fee-bump supported; V0 and unknown types rejected), extracts the contract invocation, and compares it against the canonical operation built from the proposal's stored `kind` and `payloadJson` via `buildOperationFromProposal`. The contract address, function name, and arguments must match exactly. Missing envelopes, unparseable XDR, wrong contract, or mismatched invocations are all rejected — the verification never falls through to acceptance.

**Server-driven status transitions** — The client cannot set terminal statuses (`submitted`, `failed`, `expired`) directly. `submitted` is derived from a verified SUCCESS transaction on Testnet. `failed` is derived from a verified FAILED transaction. `expired` is derived from authoritative ledger comparison (current ledger vs. proposal's `expirationLedger`). Unknown RPC results leave the proposal unverified. All status transitions use atomic conditional updates (WHERE on current status) to prevent race conditions.

**Vault registration** — On-chain contract existence is verified via `getConfig()` before a vault is recorded. Duplicate registrations are rejected. Registration is rate-limited via persistent Postgres-backed rate limiting.

**Request protection** — All write endpoints validate request bodies with Zod schemas via a streaming body-size guard that enforces the 64 KiB limit on actual UTF-8 bytes while reading (not after buffering), and rejects non-JSON content types.

**Rate limiting** — All write endpoints (vault registration, proposal creation, simulation, sync) are protected by persistent Postgres-backed rate limiting using atomic upsert operations. Per-vault and per-proposal cooldowns survive serverless cold starts and synchronize across instances. Proposal creation is additionally capped at 50 per vault per hour and vault registration at 20 per hour.

**Sync endpoint** — Per-vault persistent rate limit (30s cooldown) prevents abuse.

**Simulation endpoint** — Validates request body, rejects simulation for proposals in terminal states (`submitted`/`failed`/`expired`), enforces per-proposal persistent rate limit (5s cooldown).

**Proposal creation** — Request bodies are validated via `parseBody` with the `createProposalSchema`. Rate-limited per vault with both a cooldown and an hourly cap.

### Known Limitations

- **No authentication/authorization layer.** API routes are unauthenticated. Freighter's `signMessage` API sends `SUBMIT_BLOB` to the browser extension; the internal signing format cannot be confirmed from the installed package to match SEP-53 (`Keypair.verifyMessage`). Until Freighter's blob-signing format is verified to follow SEP-53, server-side wallet challenge-response auth cannot be reliably implemented. Signature submissions remain self-authenticating via on-chain signer verification, but other write operations (vault registration, proposal creation) are protected only by rate limiting, not caller identity. A future release should confirm Freighter SEP-53 compatibility and add wallet-based session auth.
- **Rate limiting is Postgres-backed but not infinitely scalable.** The rate limit mechanism uses atomic `INSERT ... ON CONFLICT` queries against Neon Postgres. This is reliable across serverless instances but adds a DB round-trip per protected request. Under extreme load, the rate limit table could become a hot row. This is acceptable for Testnet usage.
- **No signature replay protection across proposals.** A valid signature for one proposal's payload hash is rejected if submitted against a different proposal (different payload hash), but the system does not track consumed signatures.
- **Testnet only.** The RPC server is initialized with `allowMainnet: false`. Never deploy against Mainnet without a full audit.
- **No third-party audit.** All cryptographic verification, XDR parsing, and state management code is unaudited.

### Dependencies

Key security-relevant dependencies:

- `@stellar/stellar-sdk` v17 - Official Stellar SDK
- `@stellar/freighter-api` - Freighter wallet integration
- `@noble/post-quantum` - ML-DSA implementation (not constant-time, not independently audited)
- `@latticekeep/sdk` - Custom SDK wrapping Soroban contract interactions

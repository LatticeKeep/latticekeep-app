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

LatticeKeep v0.1.x is currently deployed on the Stellar Testnet (Protocol 30 / CAP-87). The application, SDK, and contracts have not undergone a third-party security audit. This software is not production-ready.

### Disabled Operations

The following four POST operations are **deliberately disabled** because no general authentication or authorization system exists to verify caller identity:

| Operation | Route | Status |
|-----------|-------|--------|
| Vault registration | `POST /api/vaults` | Disabled (returns 403) |
| Proposal creation | `POST /api/vaults/[id]/proposals` | Disabled (returns 403) |
| Manual vault sync | `POST /api/vaults/[id]/sync` | Disabled (returns 403) |
| Proposal simulation | `POST /api/proposals/[id]/simulate` | Disabled (returns 403) |

These endpoints return an immediate 403 response without performing any database writes, RPC calls, or other side effects. They will remain disabled until a defensible authentication mechanism is implemented and verified.

The dashboard UI may still display forms for these operations. Submission attempts will show the server's 403 error message.

### Key Management

- ML-DSA private keys are generated and stored in browser memory only
- Private keys are never sent to any API endpoint or stored in the database
- Encrypted keystores use AES-256-GCM via the Web Crypto API
- The `@noble/post-quantum` library used for ML-DSA operations is experimental

### Authentication Model

LatticeKeep does not have a general authentication or authorization layer. There is no session management, no wallet-based challenge-response auth, and no way to verify caller identity for most operations.

The only self-authenticating operation is **signature submission** (`POST /api/proposals/[id]/signatures`), which is limited to signatures that are:
1. Cryptographically verified against the proposal's stored payload hash (Ed25519 or ML-DSA)
2. Confirmed as belonging to a signer registered on the vault's on-chain signer list via Soroban RPC

CAP-87 hybrid post-quantum authentication is implemented at the contract level:
- Ed25519 signatures via Freighter wallet or demo keypairs
- ML-DSA-44/65/87 signatures via in-browser key generation
- Hybrid auth requires both Ed25519 and ML-DSA signatures to meet vault thresholds

### On-Chain Operations

- Transaction envelopes are built client-side and signed locally
- Contract errors are parsed and displayed with human-readable descriptions

### Database

- PostgreSQL via Neon serverless
- No private keys or passwords are stored
- Only public identifiers, proposal metadata, and partial signatures (public data) are persisted

### API Security Controls (v0.1.x)

**Signature verification** — Submitted partial signatures are cryptographically verified server-side before any RPC calls are made. The verification order is: (1) validate request body schema, (2) verify the signature cryptographically against the proposal's payload hash, (3) check for duplicate signatures in the database, (4) rate-limit the RPC-intensive signer lookup, (5) query the vault's on-chain signer list to confirm the signer is registered. Invalid signatures and duplicates are rejected without making any RPC calls. Signature data is redacted from GET responses.

**Proposal transaction verification (fail closed)** — Transition to `submitted` or `failed` requires a valid txHash verified on-chain. The server fetches the transaction from Soroban RPC, requires the envelope to be present and parseable, verifies the envelope type (V1 and fee-bump supported; V0 and unknown types rejected), extracts the contract invocation, and compares it against the canonical operation built from the proposal's stored `kind` and `payloadJson` via `buildOperationFromProposal`. The contract address, function name, and arguments must match exactly. Missing envelopes, unparseable XDR, wrong contract, or mismatched invocations are all rejected — the verification never falls through to acceptance. Proposal PATCH requests are rate-limited per proposal (5s cooldown).

**Server-driven status transitions** — The client cannot set terminal statuses (`submitted`, `failed`, `expired`) directly. `submitted` is derived from a verified SUCCESS transaction on Testnet. `failed` is derived from a verified FAILED transaction. `expired` is derived from authoritative ledger comparison (current ledger vs. proposal's `expirationLedger`). Unknown RPC results leave the proposal unverified. All status transitions use atomic conditional updates (WHERE on current status) to prevent race conditions.

**Proposal expiration checking** — The proposal GET route checks on-chain expiration via `getLatestLedger()`, rate-limited per proposal (10s cooldown). When the rate limit is exhausted, the stale status is returned without blocking reads.

**Request protection** — All write endpoints validate request bodies with Zod schemas via a streaming body-size guard that enforces the 64 KiB limit on actual UTF-8 bytes while reading (not after buffering). Content-Type is validated with exact media-type parsing (only `application/json` with optional `charset=utf-8`; substring matches like `application/jsonp` are rejected). Request bodies are decoded with strict UTF-8 (invalid byte sequences are rejected, not silently replaced).

**Rate limiting** — RPC-intensive operations are protected by persistent Postgres-backed rate limiting using atomic upsert operations. Per-proposal cooldowns survive serverless cold starts and synchronize across instances. The rate limiter fails closed: database errors, unexpected empty results, and invalid response values all result in the request being rejected rather than allowed. Cooldown inputs are validated (must be finite positive numbers).

| Operation | Resource key | Cooldown |
|-----------|-------------|----------|
| Proposal expiration check (GET) | `proposal-expiry-check` | 10s |
| Proposal transaction verification (PATCH) | `proposal-tx-verify` | 5s |
| Signature signer verification (POST) | `signature-signer-verify` | 3s |

**Testnet enforcement** — The RPC server configuration validates both the network passphrase (must match the exact Stellar Testnet passphrase) and the RPC URL (known Mainnet endpoints and URLs containing "mainnet" in the hostname are rejected). The SDK's `createRpcServer` is called with `allowMainnet: false`.

### Known Limitations

- **No authentication/authorization layer.** API routes are unauthenticated. There is no session management, no wallet-based challenge-response, and no way to verify caller identity. Four write operations (vault registration, proposal creation, manual sync, simulation) are disabled entirely because they cannot be authorized. Signature submission is the only self-authenticating write operation — it is limited to signatures independently verified against the stored proposal and on-chain signer registry.
- **Rate limiting is Postgres-backed but not infinitely scalable.** The rate limit mechanism uses atomic `INSERT ... ON CONFLICT` queries against Neon Postgres. This is reliable across serverless instances but adds a DB round-trip per protected request. Under extreme load, the rate limit table could become a hot row. This is acceptable for Testnet usage.
- **Rate limiter SQL not verified against real PostgreSQL.** The atomic upsert query is tested via mocked database responses. The exact SQL behaviour under concurrent transactions and row-level locking has not been validated against a real PostgreSQL instance.
- **No signature replay protection across proposals.** A valid signature for one proposal's payload hash is rejected if submitted against a different proposal (different payload hash), but the system does not track consumed signatures.
- **Testnet only.** The RPC server is initialized with `allowMainnet: false` and known Mainnet RPC URLs are rejected. However, a Testnet passphrase alone does not cryptographically prove that the configured RPC endpoint serves Testnet data. The URL-based restriction reduces misconfiguration risk but cannot guarantee endpoint authenticity. Never deploy against Mainnet without a full audit.
- **No third-party audit.** All cryptographic verification, XDR parsing, and state management code is unaudited.
- **Dashboard shows forms for disabled operations.** The dashboard UI still renders forms for vault registration, proposal creation, manual sync, and simulation. These forms submit to the server and receive 403 errors, which are displayed to the user. The forms are not removed because the UI error handling already works correctly.

### Dependencies

Key security-relevant dependencies:

- `@stellar/stellar-sdk` v17 - Official Stellar SDK
- `@stellar/freighter-api` - Freighter wallet integration
- `@noble/post-quantum` - ML-DSA implementation (not constant-time, not independently audited)
- `@latticekeep/sdk` - Custom SDK wrapping Soroban contract interactions

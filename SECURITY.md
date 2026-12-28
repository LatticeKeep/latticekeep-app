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

### Dependencies

Key security-relevant dependencies:

- `@stellar/stellar-sdk` v17 - Official Stellar SDK
- `@stellar/freighter-api` - Freighter wallet integration
- `@noble/post-quantum` - ML-DSA implementation (not constant-time, not independently audited)
- `@latticekeep/sdk` - Custom SDK wrapping Soroban contract interactions

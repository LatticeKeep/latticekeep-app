export type NodeStatus = "idle" | "active" | "pass" | "fail" | "pending";

export type ZoneId = "off-chain" | "client-sdk" | "on-chain";

export interface FlowNode {
  id: string;
  label: string;
  zone: ZoneId;
  x: number;
  y: number;
  width: number;
  height: number;
  description: string;
  repo: "latticekeep-contracts" | "latticekeep-sdk" | "latticekeep-app";
  cryptoRole: string;
  storageTtlNotes: string;
  stellarExpertLinks?: { label: string; contractId: string }[];
  badge?: string;
}

export interface FlowEdge {
  from: string;
  to: string;
  label?: string;
}

export const VERIFIER_CONTRACT_ID = "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT";

export const FLOW_NODES: FlowNode[] = [
  {
    id: "ed25519-signer",
    label: "Ed25519 Wallet Signer",
    zone: "off-chain",
    x: 60,
    y: 40,
    width: 220,
    height: 56,
    description: "Freighter Testnet or demo keypair; 32B pubkey, 64B sig",
    repo: "latticekeep-app",
    cryptoRole: "Ed25519 classical signature (curve25519)",
    storageTtlNotes: "Keys held in browser memory or Freighter extension",
  },
  {
    id: "mldsa-signer",
    label: "ML-DSA Post-Quantum Signer",
    zone: "off-chain",
    x: 60,
    y: 120,
    width: 220,
    height: 56,
    description: "Local / Encrypted Keystore / Offline CLI; ML-DSA-44/65/87; 32B SHA-256 key hash commitment",
    repo: "latticekeep-app",
    cryptoRole: "ML-DSA lattice-based signature (FIPS 204)",
    storageTtlNotes: "Secret key in browser memory or encrypted JSON keystore file; never sent to server",
  },
  {
    id: "sdk-builder",
    label: "@latticekeep/sdk Auth Builder",
    zone: "client-sdk",
    x: 370,
    y: 40,
    width: 240,
    height: 56,
    description: "Ascending sorted Vec<SignerSignature>, Pass-1 dummy footprint priming + Pass-2 verification",
    repo: "latticekeep-sdk",
    cryptoRole: "Two-pass CAP-87 simulation and hybrid auth assembly",
    storageTtlNotes: "Stateless library; no persistent storage",
    badge: "Fee Payer (Classic Ed25519 Source): outer tx network fees use Ed25519 until Stellar Stage 2",
  },
  {
    id: "soroban-host",
    label: "Soroban Host Preimage",
    zone: "on-chain",
    x: 700,
    y: 20,
    width: 220,
    height: 48,
    description: "HashIdPreimage::SorobanAuthorization, unique nonce + expiration ledger",
    repo: "latticekeep-contracts",
    cryptoRole: "Replay protection via unique nonce per auth entry",
    storageTtlNotes: "Nonce consumed on-chain; expiration ledger enforced by host",
  },
  {
    id: "check-auth",
    label: "hybrid-vault::__check_auth()",
    zone: "on-chain",
    x: 700,
    y: 84,
    width: 220,
    height: 48,
    description: "Tier classifier: Spend / Governance / Recovery; rejects approve, transfer_from, burn, mixed tiers, unsorted/duplicate signers",
    repo: "latticekeep-contracts",
    cryptoRole: "Authorization entry point and operation classifier",
    storageTtlNotes: "Contract instance storage; TTL extended on each invocation",
  },
  {
    id: "cap87-verifier",
    label: "Cross-Contract mldsa-verifier",
    zone: "on-chain",
    x: 700,
    y: 148,
    width: 220,
    height: 48,
    description: "sha256(pk) == stored_hash, CAP-87 host ml_dsa_{44,65,87}_verify, immutable context \"latticekeep-mldsa-v1\"",
    repo: "latticekeep-contracts",
    cryptoRole: "On-chain ML-DSA signature verification via CAP-87 host functions",
    storageTtlNotes: "Verifier instance is immutable; TTL managed by Soroban",
    stellarExpertLinks: [
      { label: "Verifier Contract", contractId: VERIFIER_CONTRACT_ID },
    ],
  },
  {
    id: "quorum-gate",
    label: "Dual-Class M-of-N Gate",
    zone: "on-chain",
    x: 700,
    y: 212,
    width: 220,
    height: 48,
    description: "HybridRequired: distinct Ed25519 >= M_ed AND distinct ML-DSA >= M_pq, or PostQuantumOnly",
    repo: "latticekeep-contracts",
    cryptoRole: "Enforces dual-class quorum thresholds",
    storageTtlNotes: "Auth mode stored in contract instance data",
  },
  {
    id: "policy-gate",
    label: "Spending Limit & Policy Gate",
    zone: "on-chain",
    x: 700,
    y: 276,
    width: 220,
    height: 48,
    description: "Per-asset rolling window cap, destination allowlist, two-stage propose_action -> countdown -> execute_proposal",
    repo: "latticekeep-contracts",
    cryptoRole: "Policy enforcement for asset transfers and governance",
    storageTtlNotes: "Policies and spend windows in persistent contract storage",
  },
  {
    id: "outcome-pass",
    label: "Executed On-Chain",
    zone: "on-chain",
    x: 1000,
    y: 100,
    width: 180,
    height: 48,
    description: "SAC transfer settled or timelock queued/executed",
    repo: "latticekeep-contracts",
    cryptoRole: "Successful transaction outcome",
    storageTtlNotes: "Events emitted and indexed",
  },
  {
    id: "outcome-reject",
    label: "Rejected On-Chain",
    zone: "on-chain",
    x: 1000,
    y: 220,
    width: 180,
    height: 48,
    description: "Halts at exact failing gate with parsed VaultError code or Error(Crypto, InvalidInput)",
    repo: "latticekeep-contracts",
    cryptoRole: "Failed transaction with specific error code",
    storageTtlNotes: "No state changes on rejection",
  },
];

export const FLOW_EDGES: FlowEdge[] = [
  { from: "ed25519-signer", to: "sdk-builder", label: "Ed25519 sig" },
  { from: "mldsa-signer", to: "sdk-builder", label: "ML-DSA sig" },
  { from: "sdk-builder", to: "soroban-host", label: "Signed tx" },
  { from: "soroban-host", to: "check-auth", label: "Auth preimage" },
  { from: "check-auth", to: "cap87-verifier", label: "ML-DSA verify" },
  { from: "check-auth", to: "quorum-gate", label: "Quorum check" },
  { from: "quorum-gate", to: "policy-gate", label: "Policy check" },
  { from: "policy-gate", to: "outcome-pass", label: "Approved" },
  { from: "policy-gate", to: "outcome-reject", label: "Rejected" },
  { from: "quorum-gate", to: "outcome-reject", label: "Quorum fail" },
  { from: "cap87-verifier", to: "outcome-reject", label: "Crypto fail" },
];

export const ZONE_CONFIG: Record<ZoneId, { label: string; color: string; x: number; width: number }> = {
  "off-chain": { label: "Zone 1: Off-Chain Signers", color: "#6366f1", x: 30, width: 280 },
  "client-sdk": { label: "Zone 2: Client & @latticekeep/sdk", color: "#22c55e", x: 340, width: 290 },
  "on-chain": { label: "Zone 3: On-Chain Soroban Protocol 30", color: "#f59e0b", x: 670, width: 540 },
};

export interface ScenarioPreset {
  id: string;
  label: string;
  description: string;
  steps: ScenarioStep[];
}

export interface ScenarioStep {
  activeNodeId: string;
  status: NodeStatus;
  description: string;
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: "ed25519-only",
    label: "Ed25519 Only",
    description: "Blocked at Dual-Class Gate (2109 InsufficientMlDsaThreshold)",
    steps: [
      { activeNodeId: "ed25519-signer", status: "active", description: "Ed25519 wallet signs auth entry" },
      { activeNodeId: "sdk-builder", status: "active", description: "SDK builds single-sig auth entry" },
      { activeNodeId: "soroban-host", status: "active", description: "Host validates preimage and nonce" },
      { activeNodeId: "check-auth", status: "active", description: "__check_auth classifies as Spend tier" },
      { activeNodeId: "quorum-gate", status: "fail", description: "Blocked: 0 ML-DSA sigs < M_pq=1 (error 2109)" },
      { activeNodeId: "outcome-reject", status: "fail", description: "Rejected: InsufficientMlDsaThreshold (2109)" },
    ],
  },
  {
    id: "mldsa-only",
    label: "ML-DSA Only",
    description: "Blocked at Dual-Class Gate (2108 InsufficientEd25519Threshold)",
    steps: [
      { activeNodeId: "mldsa-signer", status: "active", description: "ML-DSA signer signs auth payload" },
      { activeNodeId: "sdk-builder", status: "active", description: "SDK builds single-sig auth entry" },
      { activeNodeId: "soroban-host", status: "active", description: "Host validates preimage and nonce" },
      { activeNodeId: "check-auth", status: "active", description: "__check_auth classifies as Spend tier" },
      { activeNodeId: "quorum-gate", status: "fail", description: "Blocked: 0 Ed25519 sigs < M_ed=1 (error 2108)" },
      { activeNodeId: "outcome-reject", status: "fail", description: "Rejected: InsufficientEd25519Threshold (2108)" },
    ],
  },
  {
    id: "hybrid-pass",
    label: "Hybrid Ed25519 + ML-DSA-65",
    description: "Approved & SAC Transfer Executed",
    steps: [
      { activeNodeId: "ed25519-signer", status: "active", description: "Ed25519 wallet signs auth entry" },
      { activeNodeId: "mldsa-signer", status: "active", description: "ML-DSA-65 signer signs auth payload" },
      { activeNodeId: "sdk-builder", status: "active", description: "SDK assembles sorted hybrid auth entry (Pass-1 + Pass-2)" },
      { activeNodeId: "soroban-host", status: "active", description: "Host validates preimage and nonce" },
      { activeNodeId: "check-auth", status: "active", description: "__check_auth classifies as Spend tier" },
      { activeNodeId: "cap87-verifier", status: "pass", description: "ML-DSA-65 signature verified via CAP-87 host" },
      { activeNodeId: "quorum-gate", status: "pass", description: "Quorum met: 1 Ed25519 >= 1, 1 ML-DSA >= 1" },
      { activeNodeId: "policy-gate", status: "pass", description: "Within spending limit and allowlisted destination" },
      { activeNodeId: "outcome-pass", status: "pass", description: "SAC transfer executed on-chain" },
    ],
  },
  {
    id: "policy-block",
    label: "Over Cap / Unallowlisted",
    description: "Blocked at Policy Gate (2207 / 2205)",
    steps: [
      { activeNodeId: "ed25519-signer", status: "active", description: "Ed25519 wallet signs auth entry" },
      { activeNodeId: "mldsa-signer", status: "active", description: "ML-DSA signer signs auth payload" },
      { activeNodeId: "sdk-builder", status: "active", description: "SDK assembles sorted hybrid auth entry" },
      { activeNodeId: "soroban-host", status: "active", description: "Host validates preimage and nonce" },
      { activeNodeId: "check-auth", status: "active", description: "__check_auth classifies as Spend tier" },
      { activeNodeId: "cap87-verifier", status: "pass", description: "ML-DSA signature verified" },
      { activeNodeId: "quorum-gate", status: "pass", description: "Quorum thresholds met" },
      { activeNodeId: "policy-gate", status: "fail", description: "Blocked: amount exceeds rolling window cap (2207) or destination not allowlisted (2205)" },
      { activeNodeId: "outcome-reject", status: "fail", description: "Rejected: SpendLimitExceeded (2207) / DestinationNotAllowed (2205)" },
    ],
  },
  {
    id: "timelock-rotation",
    label: "Timelocked Signer Rotation",
    description: "Queued -> Countdown -> Executed",
    steps: [
      { activeNodeId: "ed25519-signer", status: "active", description: "Ed25519 wallet signs governance auth" },
      { activeNodeId: "mldsa-signer", status: "active", description: "ML-DSA signer signs governance auth" },
      { activeNodeId: "sdk-builder", status: "active", description: "SDK builds propose_action(AddSigner) tx" },
      { activeNodeId: "soroban-host", status: "active", description: "Host validates preimage and nonce" },
      { activeNodeId: "check-auth", status: "active", description: "__check_auth classifies as Governance tier" },
      { activeNodeId: "cap87-verifier", status: "pass", description: "ML-DSA signature verified" },
      { activeNodeId: "quorum-gate", status: "pass", description: "Quorum thresholds met" },
      { activeNodeId: "policy-gate", status: "pending", description: "Proposal queued with timelock countdown" },
      { activeNodeId: "outcome-pass", status: "pass", description: "After countdown: execute_proposal settles signer rotation" },
    ],
  },
];

export const ERROR_CODE_TO_GATE: Record<number, string> = {
  2101: "check-auth",
  2102: "check-auth",
  2103: "check-auth",
  2104: "check-auth",
  2105: "check-auth",
  2106: "check-auth",
  2107: "check-auth",
  2108: "quorum-gate",
  2109: "quorum-gate",
  2110: "quorum-gate",
  2201: "policy-gate",
  2202: "policy-gate",
  2203: "policy-gate",
  2204: "policy-gate",
  2205: "policy-gate",
  2206: "policy-gate",
  2207: "policy-gate",
  2301: "policy-gate",
  2302: "policy-gate",
  2303: "policy-gate",
  2304: "policy-gate",
};

export const ERROR_CODE_NAMES: Record<number, string> = {
  2101: "Unauthorized",
  2102: "InvalidOperation",
  2103: "MixedTierOperations",
  2104: "UnsortedSigners",
  2105: "DuplicateSigner",
  2106: "UnknownSigner",
  2107: "InvalidSignerKind",
  2108: "InsufficientEd25519Threshold",
  2109: "InsufficientMlDsaThreshold",
  2110: "InvalidAuthMode",
  2201: "PolicyNotFound",
  2202: "AssetNotConfigured",
  2203: "InvalidAsset",
  2204: "InvalidAmount",
  2205: "DestinationNotAllowed",
  2206: "AllowlistNotEnabled",
  2207: "SpendLimitExceeded",
  2301: "ProposalNotFound",
  2302: "ProposalExpired",
  2303: "TimelockNotElapsed",
  2304: "ProposalAlreadyExecuted",
};

import { rpc } from "@stellar/stellar-sdk";
import {
  createRpcServer,
  HybridVaultClient,
  MlDsaVerifierClient,
  TESTNET_NETWORK_PASSPHRASE,
} from "@latticekeep/sdk";
import {
  STELLAR_RPC_URL,
  STELLAR_NETWORK_PASSPHRASE,
  VERIFIER_CONTRACT_ID,
} from "./config";

const MAINNET_PASSPHRASE = "Public Global Stellar Network ; September 2015";

const KNOWN_MAINNET_RPC_HOSTS = [
  "horizon.stellar.org",
  "soroban.stellar.org",
  "rpc.stellar.org",
  "mainnet.sorobanrpc.com",
];

function isMainnetRpcUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (KNOWN_MAINNET_RPC_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
      return true;
    }
    if (host.includes("mainnet") && !host.includes("testnet")) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function validateRpcUrlScheme(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(
      `Invalid RPC URL "${url}" — cannot parse as a URL`,
    );
  }
  const isLocal =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "::1";
  if (!isLocal && parsed.protocol !== "https:") {
    throw new Error(
      `RPC URL "${url}" must use HTTPS for remote endpoints`,
    );
  }
}

let cachedServer: rpc.Server | null = null;

export function getRpcServer(): rpc.Server {
  if (!cachedServer) {
    if (STELLAR_NETWORK_PASSPHRASE === MAINNET_PASSPHRASE) {
      throw new Error(
        "Mainnet operation is not supported — STELLAR_NETWORK_PASSPHRASE must be the Stellar Testnet passphrase",
      );
    }
    if (STELLAR_NETWORK_PASSPHRASE !== TESTNET_NETWORK_PASSPHRASE) {
      throw new Error(
        `Unsupported network passphrase: expected "${TESTNET_NETWORK_PASSPHRASE}", ` +
          `got "${STELLAR_NETWORK_PASSPHRASE}"`,
      );
    }
    if (isMainnetRpcUrl(STELLAR_RPC_URL)) {
      throw new Error(
        `RPC URL "${STELLAR_RPC_URL}" appears to be a Mainnet endpoint — ` +
          "only Testnet RPC endpoints are supported",
      );
    }
    validateRpcUrlScheme(STELLAR_RPC_URL);
    cachedServer = createRpcServer({
      rpcUrl: STELLAR_RPC_URL,
      networkPassphrase: STELLAR_NETWORK_PASSPHRASE,
      allowMainnet: false,
    });
  }
  return cachedServer;
}

let networkVerified = false;
let verificationPromise: Promise<void> | null = null;

export function verifyRpcNetwork(): Promise<void> {
  if (networkVerified) return Promise.resolve();
  if (!verificationPromise) {
    verificationPromise = performNetworkVerification().finally(() => {
      if (!networkVerified) verificationPromise = null;
    });
  }
  return verificationPromise;
}

async function performNetworkVerification(): Promise<void> {
  const server = getRpcServer();
  let response: { passphrase?: string };
  try {
    response = await server.getNetwork();
  } catch {
    throw new Error(
      "Failed to verify RPC endpoint network identity — getNetwork() call failed",
    );
  }
  if (response.passphrase !== TESTNET_NETWORK_PASSPHRASE) {
    cachedServer = null;
    throw new Error(
      `RPC endpoint reports network "${response.passphrase}" but expected ` +
        `"${TESTNET_NETWORK_PASSPHRASE}" — refusing to operate on a non-Testnet endpoint`,
    );
  }
  networkVerified = true;
}

export async function getVerifiedRpcServer(): Promise<rpc.Server> {
  await verifyRpcNetwork();
  return getRpcServer();
}

export function _resetCachedServer(): void {
  cachedServer = null;
  networkVerified = false;
  verificationPromise = null;
}

export function getVerifierClient(): MlDsaVerifierClient {
  return new MlDsaVerifierClient({
    contractId: VERIFIER_CONTRACT_ID,
    server: getRpcServer(),
    networkPassphrase: STELLAR_NETWORK_PASSPHRASE,
  });
}

export function getVaultClient(contractId: string): HybridVaultClient {
  return new HybridVaultClient({
    contractId,
    server: getRpcServer(),
    networkPassphrase: STELLAR_NETWORK_PASSPHRASE,
  });
}

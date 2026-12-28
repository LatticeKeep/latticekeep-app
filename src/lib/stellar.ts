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
    cachedServer = createRpcServer({
      rpcUrl: STELLAR_RPC_URL,
      networkPassphrase: STELLAR_NETWORK_PASSPHRASE,
      allowMainnet: false,
    });
  }
  return cachedServer;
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

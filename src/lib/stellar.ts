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

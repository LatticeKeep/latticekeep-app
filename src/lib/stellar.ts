import { rpc } from "@stellar/stellar-sdk";
import {
  createRpcServer,
  HybridVaultClient,
  MlDsaVerifierClient,
} from "@latticekeep/sdk";
import {
  STELLAR_RPC_URL,
  STELLAR_NETWORK_PASSPHRASE,
  VERIFIER_CONTRACT_ID,
} from "./config";

let cachedServer: rpc.Server | null = null;

export function getRpcServer(): rpc.Server {
  if (!cachedServer) {
    cachedServer = createRpcServer({
      rpcUrl: STELLAR_RPC_URL,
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

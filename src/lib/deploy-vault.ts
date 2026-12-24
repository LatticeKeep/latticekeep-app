import {
  TransactionBuilder,
  Operation,
  Address,
  xdr,
  hash,
} from "@stellar/stellar-sdk";
import type { Account } from "@stellar/stellar-sdk";
import {
  encodeVaultConstructorArgs,
  SignerKind,
} from "@latticekeep/sdk";
import type {
  InitialSigner,
  AuthMode,
  GuardianConfig,
  InitialAssetPolicy,
  VaultConstructorParams,
} from "@latticekeep/sdk";
import { STELLAR_NETWORK_PASSPHRASE, VAULT_WASM_HASH, VERIFIER_CONTRACT_ID } from "./config";

export interface DeployVaultParams {
  feePayerPublicKey: string;
  initialSigners: InitialSigner[];
  authMode: AuthMode;
  timelockLedgers: number;
  proposalGraceLedgers: number;
  guardianConfig: GuardianConfig;
  initialPolicies: InitialAssetPolicy[];
}

export interface DeployVaultResult {
  transaction: ReturnType<TransactionBuilder["build"]>;
  salt: Uint8Array;
}

export function buildDeployVaultTransaction(
  sourceAccount: Account,
  params: DeployVaultParams,
): DeployVaultResult {
  const salt = crypto.getRandomValues(new Uint8Array(32));

  const constructorParams: VaultConstructorParams = {
    verifier: VERIFIER_CONTRACT_ID,
    initialSigners: params.initialSigners,
    authMode: params.authMode,
    timelockLedgers: params.timelockLedgers,
    proposalGraceLedgers: params.proposalGraceLedgers,
    guardianConfig: params.guardianConfig,
    initialPolicies: params.initialPolicies,
  };

  const constructorArgs = encodeVaultConstructorArgs(constructorParams);

  const wasmHashBytes = Buffer.from(VAULT_WASM_HASH, "hex");

  const deployOp = Operation.createCustomContract({
    address: new Address(params.feePayerPublicKey),
    wasmHash: wasmHashBytes,
    salt,
    constructorArgs,
  });

  const builder = new TransactionBuilder(sourceAccount, {
    fee: "10000000",
    networkPassphrase: STELLAR_NETWORK_PASSPHRASE,
  });

  builder.addOperation(deployOp);
  builder.setTimeout(300);

  return {
    transaction: builder.build(),
    salt,
  };
}

export function predictContractId(
  feePayerPublicKey: string,
  salt: Uint8Array,
): string {
  const deployer = new Address(feePayerPublicKey);
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(Buffer.from(STELLAR_NETWORK_PASSPHRASE, "utf-8")),
      contractIdPreimage:
        xdr.ContractIdPreimage.contractIdPreimageFromAddress(
          new xdr.ContractIdPreimageFromAddress({
            address: deployer.toScAddress(),
            salt: Buffer.from(salt),
          }),
        ),
    }),
  );
  const contractHash = hash(preimage.toXDR());
  return Address.contract(contractHash).toString();
}

export function validateDeployParams(params: DeployVaultParams): string[] {
  const errors: string[] = [];

  if (params.initialSigners.length === 0) {
    errors.push("At least one signer is required");
  }
  if (params.initialSigners.length > 10) {
    errors.push("Maximum 10 initial signers");
  }

  if (params.authMode.tag === "HybridRequired") {
    const edSigners = params.initialSigners.filter(
      (s) => s.kind === SignerKind.Ed25519,
    );
    const pqSigners = params.initialSigners.filter(
      (s) => s.kind !== SignerKind.Ed25519,
    );
    if (edSigners.length < params.authMode.config.minEd25519) {
      errors.push(
        `Need at least ${params.authMode.config.minEd25519} Ed25519 owner(s)`,
      );
    }
    if (pqSigners.length < params.authMode.config.minMldsa) {
      errors.push(
        `Need at least ${params.authMode.config.minMldsa} ML-DSA owner(s)`,
      );
    }
  }

  if (params.timelockLedgers < 1) {
    errors.push("Timelock must be at least 1 ledger");
  }
  if (params.proposalGraceLedgers < 10) {
    errors.push("Proposal grace must be at least 10 ledgers");
  }

  if (params.guardianConfig.enabled) {
    if (params.guardianConfig.threshold < 1) {
      errors.push("Guardian threshold must be at least 1");
    }
    if (params.guardianConfig.delayLedgers <= params.timelockLedgers) {
      errors.push("Guardian delay must exceed timelock");
    }
  }

  return errors;
}

import {
  Asset,
  xdr,
  rpc,
  Account,
  Address,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import {
  buildUnsignedAuthEntry,
  computeSorobanAuthPayloadHash,
  createDummyHybridSignatures,
  simulateHybridTransaction,
  parseContractError,
} from "@latticekeep/sdk";
import type {
  ProposalAction,
  SignerSignatureInput,
  DummySignerDescriptor,
  InitialSigner,
  AuthMode,
  AssetPolicy,
  GuardianConfig,
} from "@latticekeep/sdk";
import { getRpcServer, getVaultClient } from "./stellar";
import { STELLAR_NETWORK_PASSPHRASE } from "./config";

export function decimalToStroops(amount: string): bigint {
  const trimmed = amount.trim();
  if (trimmed === "" || trimmed.startsWith("-")) {
    throw new Error(`Invalid amount: "${amount}"`);
  }

  const parts = trimmed.split(".");
  if (parts.length > 2) throw new Error(`Invalid amount: "${amount}"`);

  const wholePart = parts[0] ?? "0";
  const fracPart = (parts[1] ?? "").padEnd(7, "0");

  if (fracPart.length > 7) {
    throw new Error(
      `Amount "${amount}" exceeds 7 decimal places (stroops precision)`,
    );
  }

  const stroops = BigInt(wholePart) * 10_000_000n + BigInt(fracPart);
  if (stroops <= 0n)
    throw new Error(`Amount must be positive, got "${amount}"`);
  return stroops;
}

function resolveAssetContractId(asset: string): string {
  if (asset === "native") {
    return Asset.native().contractId(STELLAR_NETWORK_PASSPHRASE);
  }
  if (/^C[A-Z2-7]{55}$/.test(asset)) {
    return asset;
  }
  throw new Error(
    `Invalid asset: "${asset}". Use "native" or a C... SAC contract ID.`,
  );
}

function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function buildOperationFromProposal(
  vaultId: string,
  kind: string,
  payloadJson: Record<string, unknown>,
): xdr.Operation {
  const client = getVaultClient(vaultId);

  if (kind === "transfer") {
    const destination = payloadJson["destination"] as string;
    const asset = payloadJson["asset"] as string;
    const amount = payloadJson["amount"] as string;
    const assetContractId = resolveAssetContractId(asset);
    const amountStroops = decimalToStroops(amount);
    return client.buildTransferOperation(
      destination,
      assetContractId,
      amountStroops,
    );
  }

  if (kind === "governance") {
    const action = buildProposalAction(payloadJson);
    return client.buildProposeActionOperation(action);
  }

  if (kind === "recovery") {
    const newOwners = (
      payloadJson["newOwners"] as Array<{
        id: string;
        kind: number;
        role: number;
      }>
    ).map((o): InitialSigner => ({
      id: fromHex(o.id),
      kind: o.kind,
      role: o.role,
    }));
    const newAuthMode = payloadJson["newAuthMode"] as AuthMode;
    return client.buildProposeRecoveryOperation(newOwners, newAuthMode);
  }

  throw new Error(`Unknown proposal kind: "${kind}"`);
}

function buildProposalAction(
  payloadJson: Record<string, unknown>,
): ProposalAction {
  const tag = payloadJson["action"] as string;

  switch (tag) {
    case "AddSigner":
      return {
        tag: "AddSigner",
        signer: {
          id: fromHex(payloadJson["signerId"] as string),
          kind: payloadJson["signerKind"] as number,
          role: (payloadJson["signerRole"] as number | undefined) ?? 0,
        },
      };
    case "RemoveSigner":
      return {
        tag: "RemoveSigner",
        signerId: fromHex(payloadJson["signerId"] as string),
      };
    case "UpdateAuthMode":
      return {
        tag: "UpdateAuthMode",
        authMode: payloadJson["authMode"] as AuthMode,
      };
    case "SetAssetPolicy":
      return {
        tag: "SetAssetPolicy",
        asset: resolveAssetContractId(payloadJson["policyAsset"] as string),
        policy: payloadJson["policy"] as AssetPolicy,
      };
    case "RemoveAssetPolicy":
      return {
        tag: "RemoveAssetPolicy",
        asset: resolveAssetContractId(payloadJson["policyAsset"] as string),
      };
    case "SetAllowlist":
      return {
        tag: "SetAllowlist",
        asset: resolveAssetContractId(payloadJson["policyAsset"] as string),
        destination: payloadJson["allowlistDestination"] as string,
        allowed: payloadJson["allowed"] as boolean,
      };
    case "UpdateTimelockConfig":
      return {
        tag: "UpdateTimelockConfig",
        timelockLedgers: payloadJson["timelockLedgers"] as number,
        proposalGraceLedgers: payloadJson["proposalGraceLedgers"] as number,
      };
    case "UpdateGuardianConfig":
      return {
        tag: "UpdateGuardianConfig",
        config: payloadJson["guardianConfig"] as GuardianConfig,
      };
    default:
      throw new Error(`Unknown governance action: "${tag}"`);
  }
}

export function extractVaultInvocation(
  authEntries: xdr.SorobanAuthorizationEntry[],
  vaultAddress: string,
): xdr.SorobanAuthorizedInvocation | undefined {
  for (const entry of authEntries) {
    const creds = entry.credentials;
    const credType = creds.type as string;

    if (
      credType !== "sorobanCredentialsAddress" &&
      credType !== "sorobanCredentialsAddressV2"
    ) {
      continue;
    }

    const addrCreds =
      (creds as unknown as Record<string, unknown>).addressV2 ??
      (creds as unknown as Record<string, unknown>).address;
    if (!addrCreds) continue;

    const scAddress = (addrCreds as { address: xdr.ScAddress }).address;
    if (!scAddress) continue;

    try {
      const entryAddress = Address.fromScAddress(scAddress).toString();
      if (entryAddress === vaultAddress) {
        return entry.rootInvocation;
      }
    } catch {
      continue;
    }
  }
  return undefined;
}

export interface PrepareAuthDataResult {
  authEntryXdr: string;
  payloadHashHex: string;
  nonce: string;
  expirationLedger: number;
}

export async function prepareProposalAuthData(params: {
  vaultId: string;
  kind: string;
  payloadJson: Record<string, unknown>;
  feePayerPublicKey: string;
}): Promise<PrepareAuthDataResult> {
  const { vaultId, kind, payloadJson, feePayerPublicKey } = params;
  const server = getRpcServer();

  const operation = buildOperationFromProposal(vaultId, kind, payloadJson);
  const accountInfo = await server.getAccount(feePayerPublicKey);
  const sourceAccount = new Account(
    feePayerPublicKey,
    accountInfo.sequenceNumber(),
  );

  const baseTx = new TransactionBuilder(sourceAccount, {
    fee: "10000000",
    networkPassphrase: STELLAR_NETWORK_PASSPHRASE,
  })
    .addOperation(operation)
    .setTimeout(300)
    .build();

  const sim = await server.simulateTransaction(baseTx);

  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(
      `Simulation failed: ${sim.error ?? "unknown simulation error"}`,
    );
  }

  if (!rpc.Api.isSimulationSuccess(sim)) {
    throw new Error("Simulation returned an unexpected response type");
  }

  const rawAuth = sim.result?.auth;
  if (!rawAuth || rawAuth.length === 0) {
    throw new Error(
      "Simulation succeeded but returned no authorization entries",
    );
  }

  const authEntries: xdr.SorobanAuthorizationEntry[] = rawAuth.map((a) =>
    typeof a === "string"
      ? xdr.SorobanAuthorizationEntry.fromXDR(a, "base64")
      : a,
  );

  const rootInvocation = extractVaultInvocation(authEntries, vaultId);

  if (!rootInvocation) {
    throw new Error(
      `Pass-1 simulation did not return an address-credential authorization entry matching vault ${vaultId}`,
    );
  }

  const nonceBytes = new Uint8Array(8);
  crypto.getRandomValues(nonceBytes);
  const dataView = new DataView(nonceBytes.buffer);
  const nonce = dataView.getBigUint64(0) & 0x7fffffffffffffffn;

  const latestLedgerRes = await server.getLatestLedger();
  const expirationLedger = latestLedgerRes.sequence + 17_280;

  const { authEntry, payloadParams } = buildUnsignedAuthEntry({
    rootInvocation,
    vaultAddress: vaultId,
    nonce,
    signatureExpirationLedger: expirationLedger,
    networkPassphrase: STELLAR_NETWORK_PASSPHRASE,
  });

  const payloadHash = computeSorobanAuthPayloadHash(payloadParams);

  return {
    authEntryXdr: authEntry.toXDR("base64"),
    payloadHashHex: toHex(payloadHash),
    nonce: nonce.toString(),
    expirationLedger,
  };
}

export interface BuildSignedTxResult {
  success: boolean;
  assembledTxXdr?: string;
  metrics?: {
    cpuInstructions: number;
    readBytes: number;
    writeBytes: number;
    minResourceFeeStroops: string;
    inclusionFeeStroops: string;
    totalFeeStroops: string;
    /** @deprecated Use minResourceFeeStroops instead. This is the resource fee, not the total fee. */
    estimatedFeeStroops: string;
    envelopeBytes: number;
  };
  vaultError?: { code: number; name: string; message: string };
}

export async function buildSignedOrSimulatedProposalTx(params: {
  proposal: {
    vaultId: string;
    kind: string;
    payloadJson: Record<string, unknown>;
    authEntryXdr: string;
    nonce: string;
    expirationLedger: number;
  };
  signatures: Array<{
    signerIdHex: string;
    signerKind: number;
    sigDataBase64: string;
  }>;
  feePayerPublicKey: string;
  useDummyPass: boolean;
  dummySignerDescriptors?: DummySignerDescriptor[];
}): Promise<BuildSignedTxResult> {
  const {
    proposal,
    signatures,
    feePayerPublicKey,
    useDummyPass,
    dummySignerDescriptors,
  } = params;
  const server = getRpcServer();

  const operation = buildOperationFromProposal(
    proposal.vaultId,
    proposal.kind,
    proposal.payloadJson,
  );
  const accountInfo = await server.getAccount(feePayerPublicKey);
  const sourceAccount = new Account(
    feePayerPublicKey,
    accountInfo.sequenceNumber(),
  );

  let sigInputs: SignerSignatureInput[];

  if (useDummyPass && signatures.length === 0 && dummySignerDescriptors) {
    sigInputs = createDummyHybridSignatures(dummySignerDescriptors);
  } else {
    sigInputs = signatures.map((s) => ({
      signerId: fromHex(s.signerIdHex),
      sigData: Uint8Array.from(Buffer.from(s.sigDataBase64, "base64")),
    }));
    sigInputs.sort((a, b) => {
      const aHex = toHex(a.signerId);
      const bHex = toHex(b.signerId);
      return aHex < bHex ? -1 : aHex > bHex ? 1 : 0;
    });
  }

  try {
    const result = await simulateHybridTransaction({
      server,
      networkPassphrase: STELLAR_NETWORK_PASSPHRASE,
      sourceAccount,
      vaultAddress: proposal.vaultId,
      operation,
      signerDescriptors: dummySignerDescriptors ?? [],
      signatures: sigInputs,
      signatureExpirationLedger: proposal.expirationLedger,
      fee: "10000000",
    });

    const m = result.metrics;
    return {
      success: true,
      assembledTxXdr: result.transaction.toXDR(),
      metrics: {
        cpuInstructions: m.cpuInstructions,
        readBytes: m.readBytes,
        writeBytes: m.writeBytes,
        minResourceFeeStroops: m.minResourceFeeStroops.toString(),
        inclusionFeeStroops: m.inclusionFeeStroops.toString(),
        totalFeeStroops: m.totalFeeStroops.toString(),
        estimatedFeeStroops: m.minResourceFeeStroops.toString(),
        envelopeBytes: m.envelopeBytes,
      },
    };
  } catch (err) {
    if (err instanceof Error && "contractErrorCode" in err) {
      const code = (err as { contractErrorCode: number }).contractErrorCode;
      const info = parseContractError(code);
      return {
        success: false,
        vaultError: info
          ? { code: info.code, name: info.name, message: err.message }
          : { code, name: "UnknownError", message: err.message },
      };
    }

    const errMsg = err instanceof Error ? err.message : String(err);
    const codeMatch = errMsg.match(/(\d{4})/);
    if (codeMatch && codeMatch[1]) {
      const code = parseInt(codeMatch[1], 10);
      const info = parseContractError(code);
      if (info) {
        return {
          success: false,
          vaultError: { code: info.code, name: info.name, message: errMsg },
        };
      }
    }

    return {
      success: false,
      vaultError: { code: 0, name: "SimulationError", message: errMsg },
    };
  }
}

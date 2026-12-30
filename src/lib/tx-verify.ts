import { xdr, StrKey } from "@stellar/stellar-sdk";
import { buildOperationFromProposal } from "./proposal-tx";

interface EnvelopeOp {
  body: {
    type: string;
    invokeHostFunctionOp?: {
      hostFunction: {
        type: string;
        invokeContract?: {
          toXDR: (fmt: string) => string;
          contractAddress: {
            type: string;
            contractId?: { value: Uint8Array } | Uint8Array;
          };
        };
      };
    };
  };
}

interface ParsedTxV1 {
  tx: { operations: EnvelopeOp[] };
}

interface ParsedInnerEnvelope {
  type: string;
  v1?: ParsedTxV1;
}

interface ParsedEnvelope {
  type: string;
  v1?: ParsedTxV1;
  feeBump?: { tx: { innerTx: ParsedInnerEnvelope } };
}

export interface VerifyResult {
  valid: boolean;
  error?: string;
}

function getOperationsFromEnvelope(envelope: ParsedEnvelope): EnvelopeOp[] | null {
  if (envelope.type === "envelopeTypeTx" && envelope.v1) {
    return envelope.v1.tx.operations;
  }
  if (
    (envelope.type === "envelopeTypeFeeBump" ||
      envelope.type === "envelopeTypeTxFeeBump") &&
    envelope.feeBump
  ) {
    const inner = envelope.feeBump.tx.innerTx;
    if (inner.v1) {
      return inner.v1.tx.operations;
    }
    return null;
  }
  return null;
}

function extractContractId(op: EnvelopeOp): string | null {
  const hf = op.body.invokeHostFunctionOp?.hostFunction;
  if (!hf || hf.type !== "hostFunctionTypeInvokeContract") return null;
  const ca = hf.invokeContract?.contractAddress;
  if (!ca || ca.type !== "scAddressTypeContract") return null;
  const raw = ca.contractId;
  if (!raw) return null;
  const bytes = raw instanceof Uint8Array ? raw : raw.value;
  return StrKey.encodeContract(Buffer.from(bytes));
}

export function verifyProposalEnvelope(
  envelopeXdrBase64: string,
  proposal: {
    vaultId: string;
    kind: string;
    payloadJson: Record<string, unknown>;
  },
): VerifyResult {
  let envelope: ParsedEnvelope;
  try {
    envelope = xdr.TransactionEnvelope.fromXDR(
      envelopeXdrBase64,
      "base64",
    ) as unknown as ParsedEnvelope;
  } catch {
    return { valid: false, error: "Invalid or unsupported XDR envelope" };
  }

  if (
    envelope.type !== "envelopeTypeTx" &&
    envelope.type !== "envelopeTypeFeeBump" &&
    envelope.type !== "envelopeTypeTxFeeBump"
  ) {
    return {
      valid: false,
      error: `Unsupported envelope type: ${envelope.type}`,
    };
  }

  const operations = getOperationsFromEnvelope(envelope);
  if (!operations || operations.length === 0) {
    return { valid: false, error: "Envelope contains no operations" };
  }

  if (operations.length !== 1) {
    return {
      valid: false,
      error: `Envelope must contain exactly 1 operation, found ${operations.length}`,
    };
  }

  const op = operations[0]!;
  if (op.body.type !== "invokeHostFunction") {
    return {
      valid: false,
      error: `Expected invokeHostFunction operation, found ${op.body.type}`,
    };
  }

  const hf = op.body.invokeHostFunctionOp?.hostFunction;
  if (!hf || hf.type !== "hostFunctionTypeInvokeContract") {
    return {
      valid: false,
      error: "No invokeHostFunction operation found in envelope",
    };
  }

  const contractId = extractContractId(op);
  if (contractId !== proposal.vaultId) {
    return {
      valid: false,
      error: `Transaction invokes contract ${contractId ?? "unknown"}, expected vault ${proposal.vaultId}`,
    };
  }

  const ic = hf.invokeContract;
  if (!ic) {
    return { valid: false, error: "Missing invokeContract args" };
  }

  let matchedInvokeXdr: string;
  try {
    matchedInvokeXdr = ic.toXDR("base64");
  } catch {
    return {
      valid: false,
      error: "Failed to serialize envelope invokeContract args",
    };
  }

  let expectedInvokeXdr: string;
  try {
    const expectedOp = buildOperationFromProposal(
      proposal.vaultId,
      proposal.kind,
      proposal.payloadJson,
    );
    const expectedOpObj = expectedOp as unknown as {
      body: {
        invokeHostFunctionOp?: {
          hostFunction: {
            invokeContract?: { toXDR: (fmt: string) => string };
          };
        };
      };
    };
    const ic =
      expectedOpObj.body.invokeHostFunctionOp?.hostFunction.invokeContract;
    if (!ic) {
      return {
        valid: false,
        error: "Expected operation is not an invokeContract",
      };
    }
    expectedInvokeXdr = ic.toXDR("base64");
  } catch (err) {
    return {
      valid: false,
      error: `Failed to build expected operation: ${err instanceof Error ? err.message : "unknown"}`,
    };
  }

  if (matchedInvokeXdr !== expectedInvokeXdr) {
    return {
      valid: false,
      error:
        "Transaction invocation does not match expected proposal operation (function or arguments differ)",
    };
  }

  return { valid: true };
}

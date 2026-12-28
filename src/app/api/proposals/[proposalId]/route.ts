import { NextResponse } from "next/server";
import { z } from "zod";
import { xdr, StrKey } from "@stellar/stellar-sdk";
import { getProposal, listSignatures, updateProposalStatus } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { getRpcServer } from "@/lib/stellar";
import { parseBody } from "@/lib/request-guard";

const patchSchema = z.object({
  status: z.enum(["submitted", "failed", "expired"]),
  txHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});

const VALID_TRANSITIONS: Record<string, string[]> = {
  collecting: ["submitted", "expired"],
  ready: ["submitted", "expired"],
  submitted: ["failed"],
};

function extractInvokedContractId(envelopeXdr: string): string | null {
  try {
    const envelope = xdr.TransactionEnvelope.fromXDR(envelopeXdr, "base64") as unknown as {
      type: string;
      v1?: { tx: { operations: Array<{ body: {
        type: string;
        invokeHostFunctionOp?: { hostFunction: {
          type: string;
          invokeContract?: { contractAddress: {
            type: string;
            contractId?: { value: Uint8Array } | Uint8Array;
          } };
        } };
      } }> } };
    };
    if (envelope.type !== "envelopeTypeTx" || !envelope.v1) {
      return null;
    }
    for (const op of envelope.v1.tx.operations) {
      if (op.body.type !== "invokeHostFunction") continue;
      const hf = op.body.invokeHostFunctionOp?.hostFunction;
      if (!hf || hf.type !== "hostFunctionTypeInvokeContract") continue;
      const ca = hf.invokeContract?.contractAddress;
      if (!ca || ca.type !== "scAddressTypeContract") continue;
      const raw = ca.contractId;
      if (!raw) continue;
      const bytes = raw instanceof Uint8Array ? raw : raw.value;
      return StrKey.encodeContract(Buffer.from(bytes));
    }
    return null;
  } catch {
    return null;
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ proposalId: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const { proposalId } = await params;
  const proposal = await getProposal(proposalId);
  if (!proposal) {
    return NextResponse.json({ error: "Proposal not found" }, { status: 404 });
  }

  const sigs = await listSignatures(proposalId);
  const redactedSigs = sigs.map((s) => ({
    id: s.id,
    signerIdHex: s.signerIdHex,
    signerKind: s.signerKind,
    signedVia: s.signedVia,
    createdAt: s.createdAt,
  }));
  return NextResponse.json({ ...proposal, signatures: redactedSigs });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ proposalId: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const { proposalId } = await params;
  const proposal = await getProposal(proposalId);
  if (!proposal) {
    return NextResponse.json({ error: "Proposal not found" }, { status: 404 });
  }

  const bodyResult = await parseBody(request, patchSchema);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, issues: bodyResult.issues },
      { status: 400 },
    );
  }

  const { status, txHash } = bodyResult.data;

  const allowed = VALID_TRANSITIONS[proposal.status];
  if (!allowed || !allowed.includes(status)) {
    return NextResponse.json(
      {
        error: `Cannot transition from '${proposal.status}' to '${status}'`,
      },
      { status: 409 },
    );
  }

  if (status === "submitted") {
    if (!txHash) {
      return NextResponse.json(
        { error: "txHash required when marking as submitted" },
        { status: 400 },
      );
    }

    try {
      const server = getRpcServer();
      const txResponse = await server.getTransaction(txHash);
      if (txResponse.status !== "SUCCESS") {
        return NextResponse.json(
          {
            error: `Transaction ${txHash} status is '${txResponse.status}', expected SUCCESS`,
          },
          { status: 422 },
        );
      }

      const envelopeXdr = (txResponse as { envelopeXdr?: { toXDR: (fmt: string) => string } }).envelopeXdr;
      if (envelopeXdr) {
        const xdrBase64 = typeof envelopeXdr === "string"
          ? envelopeXdr
          : envelopeXdr.toXDR("base64");
        const invokedContract = extractInvokedContractId(xdrBase64);
        if (invokedContract && invokedContract !== proposal.vaultId) {
          return NextResponse.json(
            {
              error: `Transaction invokes contract ${invokedContract}, expected vault ${proposal.vaultId}`,
            },
            { status: 422 },
          );
        }
      }
    } catch {
      return NextResponse.json(
        { error: "Failed to verify transaction on Soroban RPC" },
        { status: 502 },
      );
    }
  }

  await updateProposalStatus(proposalId, status, txHash);
  const updated = await getProposal(proposalId);
  return NextResponse.json(updated);
}

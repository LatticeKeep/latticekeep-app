import { NextResponse } from "next/server";
import { z } from "zod";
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

  // Validate state transition
  const allowed = VALID_TRANSITIONS[proposal.status];
  if (!allowed || !allowed.includes(status)) {
    return NextResponse.json(
      {
        error: `Cannot transition from '${proposal.status}' to '${status}'`,
      },
      { status: 409 },
    );
  }

  // "submitted" requires a txHash and on-chain verification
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
    } catch {
      return NextResponse.json(
        { error: "Failed to verify transaction on Soroban RPC" },
        { status: 502 },
      );
    }
  }

  // "ready" is not client-settable — it was removed from the allowed transitions above
  // "collecting" is the initial state and not externally settable

  await updateProposalStatus(proposalId, status, txHash);
  const updated = await getProposal(proposalId);
  return NextResponse.json(updated);
}

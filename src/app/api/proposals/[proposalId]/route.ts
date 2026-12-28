import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getProposal,
  listSignatures,
  updateProposalStatusAtomic,
  checkRateLimit,
} from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { getVerifiedRpcServer } from "@/lib/stellar";
import { parseBody } from "@/lib/request-guard";
import { verifyProposalEnvelope } from "@/lib/tx-verify";

const patchSchema = z.object({
  txHash: z.string().regex(/^[a-f0-9]{64}$/),
});

const TERMINAL_STATUSES = new Set(["submitted", "failed", "expired"]);
const SUBMITTABLE_STATUSES = ["collecting", "ready"];

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ proposalId: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 503 },
    );
  }

  const { proposalId } = await params;
  const proposal = await getProposal(proposalId);
  if (!proposal) {
    return NextResponse.json(
      { error: "Proposal not found" },
      { status: 404 },
    );
  }

  if (
    !TERMINAL_STATUSES.has(proposal.status) &&
    proposal.expirationLedger > 0
  ) {
    const rateCheck = await checkRateLimit(
      "proposal-expiry-check",
      proposalId,
      10,
    );
    if (rateCheck.allowed) {
      try {
        const server = await getVerifiedRpcServer();
        const latest = await server.getLatestLedger();
        if (latest.sequence > proposal.expirationLedger) {
          const expired = await updateProposalStatusAtomic(
            proposalId,
            "expired",
            SUBMITTABLE_STATUSES,
          );
          if (expired) {
            const updated = await getProposal(proposalId);
            if (updated) {
              const sigs = await listSignatures(proposalId);
              return NextResponse.json({
                ...updated,
                signatures: redactSignatures(sigs),
              });
            }
          }
        }
      } catch {
        // Ledger check failed — return stale status rather than block reads
      }
    }
  }

  const sigs = await listSignatures(proposalId);
  return NextResponse.json({
    ...proposal,
    signatures: redactSignatures(sigs),
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ proposalId: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 503 },
    );
  }

  const { proposalId } = await params;
  const proposal = await getProposal(proposalId);
  if (!proposal) {
    return NextResponse.json(
      { error: "Proposal not found" },
      { status: 404 },
    );
  }

  if (TERMINAL_STATUSES.has(proposal.status)) {
    return NextResponse.json(
      { error: `Proposal is already in terminal state '${proposal.status}'` },
      { status: 409 },
    );
  }

  const bodyResult = await parseBody(request, patchSchema);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, issues: bodyResult.issues },
      { status: 400 },
    );
  }

  const { txHash } = bodyResult.data;

  const rateCheck = await checkRateLimit(
    "proposal-tx-verify",
    proposalId,
    5,
  );
  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        error: "Too many verification requests for this proposal",
        retryAfter: rateCheck.retryAfterSeconds,
      },
      { status: 429 },
    );
  }

  // Check expiration before verifying tx
  try {
    const server = await getVerifiedRpcServer();
    const latest = await server.getLatestLedger();
    if (latest.sequence > proposal.expirationLedger) {
      await updateProposalStatusAtomic(
        proposalId,
        "expired",
        SUBMITTABLE_STATUSES,
      );
      return NextResponse.json(
        { error: "Proposal has expired on-chain", status: "expired" },
        { status: 409 },
      );
    }
  } catch {
    return NextResponse.json(
      { error: "Failed to check ledger for expiration" },
      { status: 502 },
    );
  }

  let txResponse: {
    status: string;
    envelopeXdr?: unknown;
  };

  try {
    const server = await getVerifiedRpcServer();
    txResponse = (await server.getTransaction(txHash)) as typeof txResponse;
  } catch {
    return NextResponse.json(
      { error: "Failed to query transaction on Soroban RPC" },
      { status: 502 },
    );
  }

  if (txResponse.status === "NOT_FOUND") {
    return NextResponse.json(
      { error: "Transaction not found on-chain" },
      { status: 422 },
    );
  }

  if (txResponse.status !== "SUCCESS" && txResponse.status !== "FAILED") {
    return NextResponse.json(
      {
        error: `Unknown transaction status '${txResponse.status}'; cannot verify`,
      },
      { status: 422 },
    );
  }

  // Fail closed: envelope MUST be present
  const rawEnvelope = txResponse.envelopeXdr;
  if (!rawEnvelope) {
    return NextResponse.json(
      {
        error:
          "RPC did not return transaction envelope; cannot verify — leaving proposal unverified",
      },
      { status: 422 },
    );
  }

  let envelopeXdrBase64: string;
  try {
    envelopeXdrBase64 =
      typeof rawEnvelope === "string"
        ? rawEnvelope
        : (rawEnvelope as { toXDR: (fmt: string) => string }).toXDR("base64");
  } catch {
    return NextResponse.json(
      { error: "Failed to serialize transaction envelope" },
      { status: 422 },
    );
  }

  // Verify the envelope matches the proposal's expected invocation
  const verification = verifyProposalEnvelope(envelopeXdrBase64, {
    vaultId: proposal.vaultId,
    kind: proposal.kind,
    payloadJson: proposal.payloadJson as Record<string, unknown>,
  });

  if (!verification.valid) {
    return NextResponse.json(
      { error: `Transaction verification failed: ${verification.error}` },
      { status: 422 },
    );
  }

  // Derive status from on-chain evidence
  const newStatus = txResponse.status === "SUCCESS" ? "submitted" : "failed";

  const updated = await updateProposalStatusAtomic(
    proposalId,
    newStatus,
    SUBMITTABLE_STATUSES,
    txHash,
  );

  if (!updated) {
    return NextResponse.json(
      {
        error:
          "Status transition failed — proposal may have been updated concurrently",
      },
      { status: 409 },
    );
  }

  const result = await getProposal(proposalId);
  return NextResponse.json(result);
}

function redactSignatures(
  sigs: Array<{
    id: string;
    signerIdHex: string;
    signerKind: number;
    signedVia: string;
    createdAt: Date;
  }>,
) {
  return sigs.map((s) => ({
    id: s.id,
    signerIdHex: s.signerIdHex,
    signerKind: s.signerKind,
    signedVia: s.signedVia,
    createdAt: s.createdAt,
  }));
}

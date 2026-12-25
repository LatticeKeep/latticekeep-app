import { NextResponse } from "next/server";
import { z } from "zod";
import { getProposal, listSignatures, updateProposalStatus } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";

const patchSchema = z.object({
  status: z.enum(["collecting", "ready", "submitted", "failed", "expired"]),
  txHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
});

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
  return NextResponse.json({ ...proposal, signatures: sigs });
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

  const body: unknown = await request.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  await updateProposalStatus(proposalId, parsed.data.status, parsed.data.txHash);

  const updated = await getProposal(proposalId);
  return NextResponse.json(updated);
}

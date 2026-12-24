import { NextResponse } from "next/server";
import { getProposal, listSignatures, insertSignature } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { addSignatureSchema } from "@/lib/validation";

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

  const signatures = await listSignatures(proposalId);
  return NextResponse.json(signatures);
}

export async function POST(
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

  if (proposal.status !== "collecting") {
    return NextResponse.json(
      { error: "Proposal is no longer collecting signatures" },
      { status: 409 },
    );
  }

  const body = await request.json();
  const parsed = addSignatureSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid signature data", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const rows = await insertSignature({
    proposalId,
    ...parsed.data,
  });

  if (rows.length === 0) {
    return NextResponse.json(
      { error: "Duplicate signature for this signer" },
      { status: 409 },
    );
  }

  return NextResponse.json(rows[0], { status: 201 });
}

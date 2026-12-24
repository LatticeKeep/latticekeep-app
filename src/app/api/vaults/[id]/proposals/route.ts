import { NextResponse } from "next/server";
import { listProposals, insertProposal, getVault } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { contractIdSchema, createProposalSchema } from "@/lib/validation";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 503 },
    );
  }

  const { id } = await params;
  const parsed = contractIdSchema.safeParse(id);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid contract ID" },
      { status: 400 },
    );
  }

  const proposals = await listProposals(parsed.data);
  return NextResponse.json(proposals);
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 503 },
    );
  }

  const { id } = await params;
  const idParsed = contractIdSchema.safeParse(id);
  if (!idParsed.success) {
    return NextResponse.json(
      { error: "Invalid contract ID" },
      { status: 400 },
    );
  }

  const vault = await getVault(idParsed.data);
  if (!vault) {
    return NextResponse.json({ error: "Vault not found" }, { status: 404 });
  }

  const body = await request.json();
  const parsed = createProposalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const proposal = await insertProposal({
    vaultId: idParsed.data,
    ...parsed.data,
  });

  return NextResponse.json(proposal, { status: 201 });
}

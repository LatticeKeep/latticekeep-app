import { NextResponse } from "next/server";
import {
  listProposals,
  insertProposal,
  getVault,
  checkRateLimit,
  countRecentRows,
} from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { contractIdSchema, createProposalSchema } from "@/lib/validation";
import { parseBody } from "@/lib/request-guard";

const PROPOSAL_CREATE_COOLDOWN_SECONDS = 10;
const MAX_PROPOSALS_PER_VAULT_PER_HOUR = 50;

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

  const rateCheck = await checkRateLimit(
    "proposal-create",
    idParsed.data,
    PROPOSAL_CREATE_COOLDOWN_SECONDS,
  );
  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        error: "Proposal creation rate limit exceeded",
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      },
      { status: 429 },
    );
  }

  const recentCount = await countRecentRows(
    "proposals",
    "vaultId",
    idParsed.data,
    3600,
  );
  if (recentCount >= MAX_PROPOSALS_PER_VAULT_PER_HOUR) {
    return NextResponse.json(
      { error: "Too many proposals created for this vault recently" },
      { status: 429 },
    );
  }

  const bodyResult = await parseBody(request, createProposalSchema);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, issues: bodyResult.issues },
      { status: 400 },
    );
  }

  const proposal = await insertProposal({
    vaultId: idParsed.data,
    ...bodyResult.data,
  });

  return NextResponse.json(proposal, { status: 201 });
}

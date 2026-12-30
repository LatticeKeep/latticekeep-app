import { NextResponse } from "next/server";
import { listProposals } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { contractIdSchema } from "@/lib/validation";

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

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Proposal creation is disabled — no authentication system is available to authorize this operation",
    },
    { status: 403 },
  );
}

import { NextResponse } from "next/server";
import { listVaults, insertVault } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { registerVaultSchema } from "@/lib/validation";

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 503 },
    );
  }

  const rows = await listVaults();
  return NextResponse.json(rows);
}

export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 503 },
    );
  }

  const body = await request.json();
  const parsed = registerVaultSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const vault = await insertVault({
    contractId: parsed.data.contractId,
    label: parsed.data.label ?? parsed.data.contractId.slice(0, 8),
    verifierId: "",
    network: "testnet",
  });

  return NextResponse.json(vault, { status: 201 });
}

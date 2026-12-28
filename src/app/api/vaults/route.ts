import { NextResponse } from "next/server";
import { listVaults } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";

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

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Vault registration is disabled — no authentication system is available to authorize this operation",
    },
    { status: 403 },
  );
}

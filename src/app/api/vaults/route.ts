import { NextResponse } from "next/server";
import { listVaults, insertVault, getVault } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { registerVaultSchema } from "@/lib/validation";
import { getVaultClient, getRpcServer } from "@/lib/stellar";
import { Account } from "@stellar/stellar-sdk";
import { parseBody } from "@/lib/request-guard";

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

  const bodyResult = await parseBody(request, registerVaultSchema);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, issues: bodyResult.issues },
      { status: 400 },
    );
  }
  const { contractId, label } = bodyResult.data;

  // Prevent duplicates
  const existing = await getVault(contractId);
  if (existing) {
    return NextResponse.json(
      { error: "Vault already registered" },
      { status: 409 },
    );
  }

  // Verify the contract exists on Testnet by querying its config
  let verifierId = "";
  try {
    const server = getRpcServer();
    const ledgerInfo = await server.getLatestLedger();
    const dummyAccount = new Account(
      "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
      ledgerInfo.sequence.toString(),
    );
    const client = getVaultClient(contractId);
    const config = await client.getConfig(dummyAccount);
    verifierId = config.verifier ?? "";
  } catch {
    return NextResponse.json(
      { error: "Contract not found or not a valid hybrid-vault on Testnet" },
      { status: 422 },
    );
  }

  const vault = await insertVault({
    contractId,
    label: label ?? contractId.slice(0, 8),
    verifierId,
    network: "testnet",
  });

  return NextResponse.json(vault, { status: 201 });
}

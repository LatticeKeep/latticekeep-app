import { NextResponse } from "next/server";
import { listVaults } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { syncVaultEvents } from "@/lib/sync-events";

export async function GET(request: Request) {
  const cronSecret = process.env["CRON_SECRET"];
  if (!cronSecret || !cronSecret.trim()) {
    return NextResponse.json(
      { error: "Server configuration error" },
      { status: 503 },
    );
  }

  const authHeader = request.headers.get("authorization");
  if (
    !authHeader ||
    !authHeader.startsWith("Bearer ") ||
    authHeader.slice(7) !== cronSecret
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 503 },
    );
  }

  const vaults = await listVaults();
  const results = [];

  for (const vault of vaults) {
    try {
      const result = await syncVaultEvents(vault.contractId);
      results.push(result);
    } catch (err) {
      results.push({
        vaultId: vault.contractId,
        error: err instanceof Error ? err.message : "Unknown error",
      });
    }
  }

  return NextResponse.json({
    synced: results.length,
    results,
    timestamp: new Date().toISOString(),
  });
}

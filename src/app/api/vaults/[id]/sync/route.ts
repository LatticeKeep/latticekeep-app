import { NextResponse } from "next/server";
import { getVault, checkRateLimit } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { contractIdSchema } from "@/lib/validation";
import { syncVaultEvents } from "@/lib/sync-events";

const SYNC_COOLDOWN_SECONDS = 30;

export async function POST(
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

  const vaultId = parsed.data;

  const vault = await getVault(vaultId);
  if (!vault) {
    return NextResponse.json({ error: "Vault not found" }, { status: 404 });
  }

  const rateCheck = await checkRateLimit("sync", vaultId, SYNC_COOLDOWN_SECONDS);
  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        error: "Sync rate limit exceeded",
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      },
      { status: 429 },
    );
  }

  try {
    const result = await syncVaultEvents(vaultId);
    return NextResponse.json({
      syncedLedger: result.latestLedger,
      newEvents: result.eventsInserted,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "Sync failed",
        message: err instanceof Error ? err.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}

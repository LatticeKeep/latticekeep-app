import { NextResponse } from "next/server";
import { getVault } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { contractIdSchema } from "@/lib/validation";
import { syncVaultEvents } from "@/lib/sync-events";

const SYNC_COOLDOWN_MS = 30_000;
const lastSyncTime = new Map<string, number>();
const activeSyncs = new Set<string>();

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

  const now = Date.now();
  const lastSync = lastSyncTime.get(vaultId) ?? 0;
  if (now - lastSync < SYNC_COOLDOWN_MS) {
    const retryAfter = Math.ceil((SYNC_COOLDOWN_MS - (now - lastSync)) / 1000);
    return NextResponse.json(
      { error: "Sync rate limit exceeded", retryAfterSeconds: retryAfter },
      { status: 429 },
    );
  }

  if (activeSyncs.has(vaultId)) {
    return NextResponse.json(
      { error: "Sync already in progress for this vault" },
      { status: 409 },
    );
  }

  activeSyncs.add(vaultId);
  try {
    lastSyncTime.set(vaultId, Date.now());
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
  } finally {
    activeSyncs.delete(vaultId);
  }
}

import { eq, desc, and, inArray, sql } from "drizzle-orm";
import { getDb } from "./index";
import {
  vaults,
  proposals,
  partialSignatures,
  indexedEvents,
} from "./schema";
import type {
  NewVault,
  NewProposal,
  NewPartialSignature,
  NewIndexedEvent,
  Vault,
  Proposal,
} from "./schema";

export async function listVaults() {
  const db = getDb();
  return db.select().from(vaults).orderBy(desc(vaults.createdAt));
}

export async function getVault(contractId: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(vaults)
    .where(eq(vaults.contractId, contractId))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertVault(vault: NewVault): Promise<Vault> {
  const db = getDb();
  const rows = await db.insert(vaults).values(vault).returning();
  return rows[0]!;
}

export async function updateVaultLedger(contractId: string, ledger: number) {
  const db = getDb();
  await db
    .update(vaults)
    .set({ lastIndexedLedger: ledger })
    .where(eq(vaults.contractId, contractId));
}

export async function listProposals(vaultId: string) {
  const db = getDb();
  return db
    .select()
    .from(proposals)
    .where(eq(proposals.vaultId, vaultId))
    .orderBy(desc(proposals.createdAt));
}

export async function getProposal(proposalId: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(proposals)
    .where(eq(proposals.id, proposalId))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertProposal(proposal: NewProposal): Promise<Proposal> {
  const db = getDb();
  const rows = await db.insert(proposals).values(proposal).returning();
  return rows[0]!;
}

export async function updateProposalStatus(
  proposalId: string,
  status: string,
  txHash?: string,
) {
  const db = getDb();
  await db
    .update(proposals)
    .set({ status, txHash, updatedAt: new Date() })
    .where(eq(proposals.id, proposalId));
}

export async function updateProposalStatusAtomic(
  proposalId: string,
  newStatus: string,
  fromStatuses: string[],
  txHash?: string,
): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .update(proposals)
    .set({ status: newStatus, txHash, updatedAt: new Date() })
    .where(
      and(
        eq(proposals.id, proposalId),
        inArray(proposals.status, fromStatuses),
      ),
    )
    .returning({ id: proposals.id });
  return rows.length > 0;
}

export async function updateProposalSimulation(
  proposalId: string,
  simJson: unknown,
) {
  const db = getDb();
  await db
    .update(proposals)
    .set({ lastSimJson: simJson, updatedAt: new Date() })
    .where(eq(proposals.id, proposalId));
}

export async function listSignatures(proposalId: string) {
  const db = getDb();
  return db
    .select()
    .from(partialSignatures)
    .where(eq(partialSignatures.proposalId, proposalId))
    .orderBy(partialSignatures.createdAt);
}

export async function insertSignature(sig: NewPartialSignature) {
  const db = getDb();
  return db
    .insert(partialSignatures)
    .values(sig)
    .onConflictDoNothing()
    .returning();
}

export async function listEvents(vaultId: string, limit = 50) {
  const db = getDb();
  return db
    .select()
    .from(indexedEvents)
    .where(eq(indexedEvents.vaultId, vaultId))
    .orderBy(desc(indexedEvents.ledger))
    .limit(limit);
}

export async function upsertEvents(events: NewIndexedEvent[]) {
  if (events.length === 0) return;
  const db = getDb();
  await db
    .insert(indexedEvents)
    .values(events)
    .onConflictDoNothing();
}

export async function getMaxEventLedger(vaultId: string): Promise<number> {
  const db = getDb();
  const rows = await db
    .select({ ledger: indexedEvents.ledger })
    .from(indexedEvents)
    .where(eq(indexedEvents.vaultId, vaultId))
    .orderBy(desc(indexedEvents.ledger))
    .limit(1);
  return rows[0]?.ledger ?? 0;
}

export async function checkRateLimit(
  resource: string,
  identifier: string,
  cooldownSeconds: number,
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  if (
    !Number.isFinite(cooldownSeconds) ||
    cooldownSeconds <= 0 ||
    cooldownSeconds > 86400
  ) {
    return { allowed: false, retryAfterSeconds: 1 };
  }

  let result: { rows: Array<{ was_updated: string; secs_remaining: string }> };
  try {
    const db = getDb();
    result = await db.execute<{
      was_updated: string;
      secs_remaining: string;
    }>(sql`
      INSERT INTO rate_limits (resource, identifier, last_action_at)
      VALUES (${resource}, ${identifier}, NOW())
      ON CONFLICT (resource, identifier) DO UPDATE
        SET last_action_at = CASE
          WHEN rate_limits.last_action_at + make_interval(secs => ${cooldownSeconds}::double precision) <= NOW()
          THEN NOW()
          ELSE rate_limits.last_action_at
        END
      RETURNING
        (last_action_at = NOW())::text AS was_updated,
        GREATEST(0, EXTRACT(EPOCH FROM (
          last_action_at + make_interval(secs => ${cooldownSeconds}::double precision) - NOW()
        )))::text AS secs_remaining
    `);
  } catch {
    return { allowed: false, retryAfterSeconds: 1 };
  }

  const row = result.rows[0];
  if (!row || (row.was_updated !== "true" && row.was_updated !== "false")) {
    return { allowed: false, retryAfterSeconds: 1 };
  }

  if (row.was_updated === "true") {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const remaining = parseFloat(row.secs_remaining);
  if (!Number.isFinite(remaining)) {
    return { allowed: false, retryAfterSeconds: 1 };
  }
  return {
    allowed: false,
    retryAfterSeconds: Math.max(1, Math.ceil(remaining)),
  };
}

export async function countRecentRows(
  table: "proposals" | "vaults",
  filterColumn: string,
  filterValue: string,
  windowSeconds: number,
): Promise<number> {
  const db = getDb();
  const cutoff = new Date(Date.now() - windowSeconds * 1000);
  if (table === "proposals") {
    const rows = await db
      .select({ cnt: sql<number>`count(*)` })
      .from(proposals)
      .where(
        and(
          eq(proposals.vaultId, filterValue),
          sql`${proposals.createdAt} >= ${cutoff}`,
        ),
      );
    return Number(rows[0]?.cnt ?? 0);
  }
  const rows = await db
    .select({ cnt: sql<number>`count(*)` })
    .from(vaults)
    .where(sql`${vaults.createdAt} >= ${cutoff}`);
  return Number(rows[0]?.cnt ?? 0);
}

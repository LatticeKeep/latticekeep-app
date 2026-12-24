import { eq, desc } from "drizzle-orm";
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

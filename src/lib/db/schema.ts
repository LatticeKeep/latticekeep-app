import {
  pgTable,
  text,
  timestamp,
  integer,
  jsonb,
  uuid,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const vaults = pgTable("vaults", {
  contractId: text("contract_id").primaryKey(),
  label: text("label").notNull(),
  verifierId: text("verifier_id").notNull(),
  network: text("network").notNull().default("testnet"),
  createdTxHash: text("created_tx_hash"),
  lastIndexedLedger: integer("last_indexed_ledger").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const proposals = pgTable("proposals", {
  id: uuid("id").primaryKey().defaultRandom(),
  vaultId: text("vault_id")
    .notNull()
    .references(() => vaults.contractId),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  payloadJson: jsonb("payload_json").notNull(),
  authEntryXdr: text("auth_entry_xdr").notNull(),
  payloadHashHex: text("payload_hash_hex").notNull(),
  nonce: text("nonce").notNull(),
  expirationLedger: integer("expiration_ledger").notNull(),
  status: text("status").notNull().default("collecting"),
  txHash: text("tx_hash"),
  lastSimJson: jsonb("last_sim_json"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const partialSignatures = pgTable(
  "partial_signatures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proposalId: uuid("proposal_id")
      .notNull()
      .references(() => proposals.id, { onDelete: "cascade" }),
    signerIdHex: text("signer_id_hex").notNull(),
    signerKind: integer("signer_kind").notNull(),
    sigDataBase64: text("sig_data_base64").notNull(),
    signedVia: text("signed_via").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("partial_signatures_proposal_signer_idx").on(
      table.proposalId,
      table.signerIdHex,
    ),
  ],
);

export const indexedEvents = pgTable(
  "indexed_events",
  {
    id: text("id").primaryKey(),
    vaultId: text("vault_id")
      .notNull()
      .references(() => vaults.contractId),
    ledger: integer("ledger").notNull(),
    ledgerClosedAt: text("ledger_closed_at").notNull(),
    txHash: text("tx_hash").notNull(),
    eventType: text("event_type").notNull(),
    payloadJson: jsonb("payload_json").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("indexed_events_vault_ledger_idx").on(table.vaultId, table.ledger),
  ],
);

export type Vault = typeof vaults.$inferSelect;
export type NewVault = typeof vaults.$inferInsert;
export type Proposal = typeof proposals.$inferSelect;
export type NewProposal = typeof proposals.$inferInsert;
export type PartialSignature = typeof partialSignatures.$inferSelect;
export type NewPartialSignature = typeof partialSignatures.$inferInsert;
export const rateLimits = pgTable(
  "rate_limits",
  {
    resource: text("resource").notNull(),
    identifier: text("identifier").notNull(),
    lastActionAt: timestamp("last_action_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("rate_limits_resource_identifier_idx").on(
      table.resource,
      table.identifier,
    ),
  ],
);

export type IndexedEvent = typeof indexedEvents.$inferSelect;
export type NewIndexedEvent = typeof indexedEvents.$inferInsert;

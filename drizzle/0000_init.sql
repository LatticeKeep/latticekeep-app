CREATE TABLE IF NOT EXISTS "vaults" (
  "contract_id" text PRIMARY KEY,
  "label" text NOT NULL,
  "verifier_id" text NOT NULL,
  "network" text NOT NULL DEFAULT 'testnet',
  "created_tx_hash" text,
  "last_indexed_ledger" integer NOT NULL DEFAULT 0,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "proposals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "vault_id" text NOT NULL REFERENCES "vaults"("contract_id"),
  "kind" text NOT NULL,
  "title" text NOT NULL,
  "payload_json" jsonb NOT NULL,
  "auth_entry_xdr" text NOT NULL,
  "payload_hash_hex" text NOT NULL,
  "nonce" text NOT NULL,
  "expiration_ledger" integer NOT NULL,
  "status" text NOT NULL DEFAULT 'collecting',
  "tx_hash" text,
  "last_sim_json" jsonb,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "partial_signatures" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "proposal_id" uuid NOT NULL REFERENCES "proposals"("id") ON DELETE CASCADE,
  "signer_id_hex" text NOT NULL,
  "signer_kind" integer NOT NULL,
  "sig_data_base64" text NOT NULL,
  "signed_via" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "partial_signatures_proposal_signer_idx"
  ON "partial_signatures" ("proposal_id", "signer_id_hex");

CREATE TABLE IF NOT EXISTS "indexed_events" (
  "id" text PRIMARY KEY,
  "vault_id" text NOT NULL REFERENCES "vaults"("contract_id"),
  "ledger" integer NOT NULL,
  "ledger_closed_at" text NOT NULL,
  "tx_hash" text NOT NULL,
  "event_type" text NOT NULL,
  "payload_json" jsonb NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "indexed_events_vault_ledger_idx"
  ON "indexed_events" ("vault_id", "ledger" DESC);

CREATE TABLE IF NOT EXISTS "rate_limits" (
  "resource" text NOT NULL,
  "identifier" text NOT NULL,
  "last_action_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "rate_limits_resource_identifier_idx"
  ON "rate_limits" ("resource", "identifier");

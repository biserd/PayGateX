-- Legacy URLs are reconstructed only after checking the supplied token hash.
UPDATE paygate_purchases SET resource = json_set(resource, '$.url', '/x402/tools/' || operation_id)
 WHERE instr(resource->>'url','/x402/purchases/') > 0;
UPDATE paygate_purchases SET auth_cipher = NULL WHERE state IN ('succeeded','failed');
CREATE INDEX paygate_reserved ON paygate_purchases(created_at) WHERE authorization_key IS NOT NULL;
CREATE UNIQUE INDEX paygate_confirmed_transfer ON paygate_purchases(
  lower(settlement->>'network'), lower(settlement->>'transaction')
) WHERE settlement IS NOT NULL;
CREATE INDEX paygate_directory ON paygate_operations(status, updated_at DESC);
CREATE TABLE paygate_health (
  operation_id TEXT PRIMARY KEY REFERENCES paygate_operations(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL, checked_at TEXT NOT NULL, latency_ms INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('reachable','mismatch','unavailable'))
);

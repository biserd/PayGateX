-- Apply only after the recovery reader that reconstructs URLs has been installed.
UPDATE paygate_purchases SET resource = jsonb_set(resource, '{url}', to_jsonb('/x402/tools/' || operation_id::text))
 WHERE resource->>'url' LIKE '%/x402/purchases/%';
UPDATE paygate_purchases SET auth_cipher = NULL WHERE state IN ('succeeded','failed');
CREATE UNIQUE INDEX IF NOT EXISTS paygate_confirmed_transfer ON paygate_purchases(
  lower(settlement->>'network'), lower(settlement->>'transaction')
) WHERE settlement IS NOT NULL;
CREATE INDEX IF NOT EXISTS paygate_directory ON paygate_operations(status, updated_at DESC);

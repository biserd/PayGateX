CREATE TABLE paygate_events (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  operation_id TEXT NOT NULL REFERENCES paygate_operations(id),
  purchase_id TEXT,
  kind TEXT NOT NULL,
  occurred_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX paygate_events_date ON paygate_events(occurred_at,kind);
CREATE TRIGGER record_delivery AFTER UPDATE OF state ON paygate_purchases WHEN NEW.state <> OLD.state
BEGIN
  INSERT INTO paygate_events(operation_id,purchase_id,kind) VALUES(NEW.operation_id,NEW.id,
    CASE NEW.state WHEN 'settling' THEN 'payment.verified' WHEN 'paid' THEN 'settlement.confirmed'
    WHEN 'succeeded' THEN 'delivery.succeeded' WHEN 'failed' THEN 'delivery.failed'
    WHEN 'fulfilling' THEN 'delivery.started' ELSE NEW.state END);
END;
CREATE TRIGGER record_draft AFTER INSERT ON paygate_operations
BEGIN
  INSERT INTO paygate_events(operation_id,kind) VALUES(NEW.id,'service.created');
END;
CREATE TRIGGER record_service AFTER UPDATE ON paygate_operations
BEGIN
  INSERT INTO paygate_events(operation_id,kind) SELECT NEW.id,CASE WHEN NEW.status='published' THEN 'service.published'
    ELSE 'service.paused' END WHERE (NEW.status='published') <> (OLD.status='published');
  INSERT INTO paygate_events(operation_id,kind) SELECT NEW.id,'payout.changed'
    WHERE lower(NEW.config->>'payTo') <> lower(OLD.config->>'payTo');
END;
CREATE TRIGGER record_health AFTER INSERT ON paygate_health
BEGIN
  INSERT INTO paygate_events(operation_id,kind) VALUES(NEW.operation_id,'metadata.' || NEW.outcome);
END;
CREATE TABLE paygate_hooks (
  operation_id TEXT PRIMARY KEY REFERENCES paygate_operations(id),
  destination TEXT NOT NULL, secret_cipher TEXT NOT NULL, version TEXT NOT NULL
);
CREATE TABLE paygate_outbox (
  event_id TEXT PRIMARY KEY REFERENCES paygate_events(id),
  hook_version TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER DEFAULT (unixepoch()),
  status TEXT NOT NULL DEFAULT 'pending', lease TEXT
);
CREATE INDEX paygate_next_hook ON paygate_outbox(next_at);
CREATE TRIGGER queue_event AFTER INSERT ON paygate_events
WHEN NEW.kind NOT IN ('delivery.started','payout.changed')
BEGIN
  INSERT INTO paygate_outbox(event_id,hook_version)
    SELECT NEW.id,version FROM paygate_hooks WHERE operation_id=NEW.operation_id;
END;

CREATE VIEW paygate_operations_report AS
SELECT o.id, o.status, o.config->>'name' AS service, o.org_id AS workspace,
  count(p.id) AS quotes, count(p.authorization_key) AS verified, count(p.settlement) AS settled,
  count(*) FILTER(WHERE p.state='succeeded') AS delivered,
  count(*) FILTER(WHERE p.state='failed') AS failed,
  count(*) FILTER(WHERE p.state IN ('payment_unknown','upstream_unknown','retryable')
    OR (p.state IN ('settling','fulfilling','paid') AND unixepoch(p.updated_at)<unixepoch()-90)) AS investigate,
  coalesce(sum(CAST(p.requirement->>'amount' AS INTEGER)) FILTER(WHERE p.settlement IS NOT NULL),0) AS test_atomic,
  count(*) FILTER(WHERE p.settlement IS NOT NULL AND (p.settlement->>'network' IS NOT p.requirement->>'network'
    OR lower(p.evm_authorization->>'to') IS NOT lower(p.requirement->>'payTo')
    OR p.evm_authorization->>'value' IS NOT p.requirement->>'amount')) AS mismatches,
  h.outcome,h.checked_at
FROM paygate_operations o LEFT JOIN paygate_purchases p ON p.operation_id=o.id
LEFT JOIN paygate_health h ON h.operation_id=o.id AND o.revision=h.revision GROUP BY o.id;

CREATE TABLE paygate_test_billing (
  workspace TEXT PRIMARY KEY REFERENCES seller_users(id),
  customer TEXT UNIQUE NOT NULL, subscription TEXT UNIQUE NOT NULL,
  price TEXT, status TEXT NOT NULL DEFAULT 'inactive', changed_at INTEGER NOT NULL DEFAULT 0,
  grace_until INTEGER, invoice TEXT
);
CREATE TABLE paygate_test_events(id TEXT PRIMARY KEY, received_at INTEGER NOT NULL DEFAULT (unixepoch()));

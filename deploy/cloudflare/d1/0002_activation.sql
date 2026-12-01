ALTER TABLE auth_login_links ADD COLUMN landing_path TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE auth_login_links ADD COLUMN source TEXT NOT NULL DEFAULT 'untagged';
ALTER TABLE auth_login_links ADD COLUMN campaign TEXT NOT NULL DEFAULT 'none';

CREATE TABLE paygate_funnel_daily (
  day TEXT NOT NULL,
  event TEXT NOT NULL CHECK (event IN ('link_sent','sign_in','sandbox_call','first_publish')),
  landing_path TEXT NOT NULL,
  source TEXT NOT NULL,
  campaign TEXT NOT NULL,
  total INTEGER NOT NULL,
  PRIMARY KEY (day, event, landing_path, source, campaign)
);

CREATE TABLE paygate_activation (
  workspace_id TEXT PRIMARY KEY REFERENCES seller_users(id) ON DELETE CASCADE,
  landing_path TEXT NOT NULL,
  source TEXT NOT NULL,
  campaign TEXT NOT NULL,
  first_signed_in_at INTEGER NOT NULL,
  first_tested_at INTEGER,
  first_published_at INTEGER
);

CREATE TRIGGER track_new_workspace AFTER INSERT ON seller_users
BEGIN
  INSERT INTO paygate_activation (workspace_id, landing_path, source, campaign, first_signed_in_at)
  SELECT NEW.id, landing_path, source, campaign, unixepoch()
  FROM auth_login_links WHERE email = NEW.email AND expires_at > unixepoch();
END;

CREATE TRIGGER track_completed_sign_in AFTER INSERT ON seller_sessions
BEGIN
  INSERT INTO paygate_funnel_daily (day, event, landing_path, source, campaign, total)
  SELECT date('now'), 'sign_in', l.landing_path, l.source, l.campaign, 1
  FROM auth_login_links l JOIN seller_users u ON u.email = l.email
  WHERE u.id = NEW.user_id AND l.expires_at > unixepoch()
  ON CONFLICT (day, event, landing_path, source, campaign) DO UPDATE SET total = total + 1;
END;

CREATE TRIGGER track_successful_sandbox AFTER UPDATE OF tested_revision ON paygate_operations
WHEN NEW.tested_revision = NEW.revision AND NEW.revision = OLD.revision
BEGIN
  UPDATE paygate_activation SET first_tested_at = unixepoch()
    WHERE workspace_id = NEW.org_id AND first_tested_at IS NULL;
  INSERT INTO paygate_funnel_daily (day, event, landing_path, source, campaign, total)
  VALUES (date('now'), 'sandbox_call',
    COALESCE((SELECT landing_path FROM paygate_activation WHERE workspace_id = NEW.org_id), 'unknown'),
    COALESCE((SELECT source FROM paygate_activation WHERE workspace_id = NEW.org_id), 'untagged'),
    COALESCE((SELECT campaign FROM paygate_activation WHERE workspace_id = NEW.org_id), 'none'), 1)
  ON CONFLICT (day, event, landing_path, source, campaign) DO UPDATE SET total = total + 1;
END;

CREATE TRIGGER track_first_publish AFTER UPDATE OF status ON paygate_operations
WHEN NEW.status = 'published' AND OLD.status <> 'published'
BEGIN
  UPDATE paygate_activation SET first_published_at = unixepoch()
    WHERE workspace_id = NEW.org_id AND first_published_at IS NULL;
END;

CREATE TRIGGER count_first_publish AFTER UPDATE OF first_published_at ON paygate_activation
WHEN OLD.first_published_at IS NULL AND NEW.first_published_at IS NOT NULL
BEGIN
  INSERT INTO paygate_funnel_daily (day, event, landing_path, source, campaign, total)
  VALUES (date('now'), 'first_publish', NEW.landing_path, NEW.source, NEW.campaign, 1)
  ON CONFLICT (day, event, landing_path, source, campaign) DO UPDATE SET total = total + 1;
END;

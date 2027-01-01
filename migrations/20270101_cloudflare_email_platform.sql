-- Cloudflare-native email platform: brand settings, developer API keys, and audit logs.
CREATE TABLE IF NOT EXISTS email_brand_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  company_name TEXT NOT NULL DEFAULT 'Air Snatcher',
  website_url TEXT NOT NULL DEFAULT 'https://air-snatcher.pages.dev',
  sender_name TEXT NOT NULL DEFAULT 'Air Snatcher',
  sender_email TEXT NOT NULL DEFAULT '',
  reply_to_email TEXT NOT NULL DEFAULT '',
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO email_brand_settings (id, company_name, website_url, sender_name)
VALUES (1, 'Air Snatcher', 'https://air-snatcher.pages.dev', 'Air Snatcher');

CREATE TABLE IF NOT EXISTS email_api_keys (
  id TEXT PRIMARY KEY,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at TEXT,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_email_api_keys_active ON email_api_keys(key_prefix, revoked_at);

CREATE TABLE IF NOT EXISTS email_send_logs (
  id TEXT PRIMARY KEY,
  api_key_id TEXT,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('QUEUED','DELIVERED','BOUNCED','SUPPRESSED','REJECTED','FAILED')),
  provider_message_id TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_email_send_logs_created ON email_send_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_email_send_logs_key_created ON email_send_logs(api_key_id, created_at);

-- Atomic per-key daily quota counter. Prevents concurrent requests from
-- exceeding the configured limit through a COUNT-then-INSERT race.
CREATE TABLE IF NOT EXISTS email_api_daily_usage (
  api_key_id TEXT NOT NULL,
  usage_date TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  PRIMARY KEY (api_key_id, usage_date),
  FOREIGN KEY (api_key_id) REFERENCES email_api_keys(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_email_api_daily_usage_date
ON email_api_daily_usage(usage_date);

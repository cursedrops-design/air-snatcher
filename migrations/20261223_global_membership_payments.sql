-- AIR SNATCHER global membership payments (additive D1 migration)
-- Apply to the existing air-snatcher-db only after reviewing the backup.
-- Country catalogue is ISO 3166-1 alpha-2 based; seed the complete current ISO list
-- through the backend migration/seed job. Do not infer payment availability from country presence.

CREATE TABLE IF NOT EXISTS payment_countries (
  country_code TEXT PRIMARY KEY CHECK(length(country_code) = 2),
  country_name TEXT NOT NULL,
  default_currency TEXT NOT NULL CHECK(length(default_currency) = 3),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payment_country_currencies (
  country_code TEXT NOT NULL REFERENCES payment_countries(country_code),
  currency_code TEXT NOT NULL CHECK(length(currency_code) = 3),
  is_default INTEGER NOT NULL DEFAULT 0 CHECK(is_default IN (0,1)),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  PRIMARY KEY(country_code, currency_code)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_country_one_default_currency
  ON payment_country_currencies(country_code) WHERE is_default = 1;

CREATE TABLE IF NOT EXISTS membership_payment_methods (
  id TEXT PRIMARY KEY,
  country_code TEXT NOT NULL REFERENCES payment_countries(country_code),
  method_code TEXT NOT NULL,
  display_name TEXT NOT NULL,
  provider_name TEXT NOT NULL DEFAULT '',
  currency_code TEXT NOT NULL CHECK(length(currency_code) = 3),
  instructions_public TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  gateway_mode TEXT NOT NULL DEFAULT 'MANUAL' CHECK(gateway_mode IN ('MANUAL','HOSTED_CHECKOUT','API')),
  config_encrypted TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  updated_by TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(country_code, method_code, currency_code)
);
CREATE INDEX IF NOT EXISTS idx_membership_payment_methods_country
  ON membership_payment_methods(country_code, enabled);

CREATE TABLE IF NOT EXISTS membership_payment_beneficiaries (
  id TEXT PRIMARY KEY,
  country_code TEXT NOT NULL REFERENCES payment_countries(country_code),
  method_id TEXT NOT NULL REFERENCES membership_payment_methods(id),
  label TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK(length(currency_code) = 3),
  -- Sensitive bank/UPI/beneficiary data must be authenticated-encrypted by the Worker
  -- before storage. Never store plaintext account numbers, credentials or gateway secrets.
  details_encrypted TEXT NOT NULL,
  instructions_public TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_by TEXT,
  updated_by TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_membership_beneficiaries_country_method
  ON membership_payment_beneficiaries(country_code, method_id, active);

CREATE TABLE IF NOT EXISTS membership_payment_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  country_code TEXT NOT NULL REFERENCES payment_countries(country_code),
  currency_code TEXT NOT NULL CHECK(length(currency_code) = 3),
  plan_key TEXT NOT NULL,
  plan_name_snapshot TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  payment_method_id TEXT NOT NULL REFERENCES membership_payment_methods(id),
  beneficiary_id TEXT REFERENCES membership_payment_beneficiaries(id),
  status TEXT NOT NULL DEFAULT 'AWAITING_OWNER_DETAILS'
    CHECK(status IN ('AWAITING_OWNER_DETAILS','AWAITING_USER_PAYMENT','PROOF_SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','CANCELLED','REFUND_PENDING','REFUNDED','DISPUTED','EXPIRED')),
  owner_instructions_snapshot TEXT NOT NULL DEFAULT '',
  beneficiary_snapshot_encrypted TEXT NOT NULL DEFAULT '',
  payment_reference TEXT NOT NULL DEFAULT '',
  receipt_object_key TEXT NOT NULL DEFAULT '',
  receipt_mime TEXT NOT NULL DEFAULT '',
  receipt_size INTEGER NOT NULL DEFAULT 0,
  user_note TEXT NOT NULL DEFAULT '',
  owner_review_note TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  reviewed_at TEXT,
  approved_at TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_membership_payment_requests_owner_queue
  ON membership_payment_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_membership_payment_requests_user
  ON membership_payment_requests(user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_membership_payment_reference_unique
  ON membership_payment_requests(country_code, payment_reference)
  WHERE payment_reference <> '';

CREATE TABLE IF NOT EXISTS membership_payment_events (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES membership_payment_requests(id),
  actor_id TEXT,
  actor_role TEXT NOT NULL,
  event_type TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_membership_payment_events_request
  ON membership_payment_events(request_id, created_at);

CREATE TABLE IF NOT EXISTS membership_payment_refunds (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES membership_payment_requests(id),
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  currency_code TEXT NOT NULL CHECK(length(currency_code) = 3),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'REQUESTED'
    CHECK(status IN ('REQUESTED','APPROVED','PROCESSING','COMPLETED','REJECTED')),
  external_reference TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS membership_payment_disputes (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES membership_payment_requests(id),
  opened_by TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK(status IN ('OPEN','INVESTIGATING','RESOLVED_USER','RESOLVED_OWNER','CLOSED')),
  resolution_note TEXT NOT NULL DEFAULT '',
  resolved_by TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Expiry never auto-deletes financial records. Owner-facing history can be hidden/archived
-- separately while required audit and tax records remain access-restricted for their
-- applicable statutory retention periods.
CREATE TABLE IF NOT EXISTS membership_payment_retention_actions (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES membership_payment_requests(id),
  action TEXT NOT NULL CHECK(action IN ('HIDDEN_FROM_USER_HISTORY','ARCHIVED','ANONYMIZATION_REQUESTED','ANONYMIZED')),
  reason TEXT NOT NULL,
  performed_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_membership_payment_retention_request
  ON membership_payment_retention_actions(request_id, created_at);

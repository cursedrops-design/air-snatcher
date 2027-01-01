-- Air Snatcher Universal Brand Marketing Network: Owner-controlled connector registry and VIP entitlements.
-- All connectors start as PROPOSED; only verified integrations may be activated.
CREATE TABLE IF NOT EXISTS as_marketplace_connectors (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'MARKETPLACE',
  website_url TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  integration_type TEXT NOT NULL CHECK(integration_type IN ('OFFICIAL_API','PARTNER_API','OAUTH','MANUAL')),
  cost_model TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK(cost_model IN ('FREE','PAID','UNKNOWN')),
  status TEXT NOT NULL DEFAULT 'PROPOSED' CHECK(status IN ('PROPOSED','AWAITING_APPROVAL','SANDBOX','ACTIVE','PAUSED','RETIRED')),
  supported_operations_json TEXT NOT NULL DEFAULT '[]',
  regions_json TEXT NOT NULL DEFAULT '[]',
  terms_url TEXT NOT NULL DEFAULT '',
  verification_note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  approved_by TEXT,
  approved_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_as_marketplace_connectors_status ON as_marketplace_connectors(status,created_at DESC);

CREATE TABLE IF NOT EXISTS as_network_partner_applications (
  id TEXT PRIMARY KEY,
  applicant_user_id TEXT,
  applicant_type TEXT NOT NULL CHECK(applicant_type IN ('BRAND','AGENCY','MARKETPLACE')),
  organisation_name TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  website_url TEXT NOT NULL DEFAULT '',
  requested_marketplaces_json TEXT NOT NULL DEFAULT '[]',
  integration_details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','NEEDS_INFO','APPROVED','REJECTED')),
  owner_note TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_as_network_applications_status ON as_network_partner_applications(status,created_at DESC);

CREATE TABLE IF NOT EXISTS as_network_plan_entitlements (
  plan_key TEXT PRIMARY KEY,
  api_requests_per_minute INTEGER NOT NULL DEFAULT 0 CHECK(api_requests_per_minute>=0),
  api_requests_daily INTEGER NOT NULL DEFAULT 0 CHECK(api_requests_daily>=0),
  api_clients INTEGER NOT NULL DEFAULT 0 CHECK(api_clients>=0),
  marketplace_connections INTEGER NOT NULL DEFAULT 0 CHECK(marketplace_connections>=0),
  product_slots INTEGER NOT NULL DEFAULT 0 CHECK(product_slots>=0),
  campaign_slots INTEGER NOT NULL DEFAULT 0 CHECK(campaign_slots>=0),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

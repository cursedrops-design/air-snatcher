-- Automatic exchange-rate metadata. Existing owner-entered rows remain MANUAL.
ALTER TABLE membership_currency_rates ADD COLUMN rate_source TEXT NOT NULL DEFAULT 'MANUAL';
ALTER TABLE membership_currency_rates ADD COLUMN fetched_at TEXT;

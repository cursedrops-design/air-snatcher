-- Air Snatcher: repair membership schema for existing D1 databases.
-- Run ONCE on air-snatcher-db after backing up. Does not delete requests.
-- Existing requests default to MONTHLY; review any historical yearly requests.
ALTER TABLE membership_payment_requests ADD COLUMN billing_period TEXT NOT NULL DEFAULT 'MONTHLY' CHECK(billing_period IN ('MONTHLY','YEARLY'));
CREATE TABLE IF NOT EXISTS membership_currency_rates (
 country_code TEXT NOT NULL, currency_code TEXT NOT NULL,
 rate_micros INTEGER NOT NULL CHECK(rate_micros > 0),
 updated_by TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(country_code,currency_code),
 FOREIGN KEY(country_code,currency_code) REFERENCES payment_country_currencies(country_code,currency_code)
);

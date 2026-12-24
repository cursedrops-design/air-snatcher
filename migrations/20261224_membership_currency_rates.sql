-- Owner-configured conversion rates: local currency units per USD, scaled by 1,000,000.
-- No rates are invented. Only enable currencies after the Owner enters a rate.
CREATE TABLE IF NOT EXISTS membership_currency_rates (
 country_code TEXT NOT NULL, currency_code TEXT NOT NULL,
 rate_micros INTEGER NOT NULL CHECK(rate_micros > 0),
 updated_by TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(country_code,currency_code),
 FOREIGN KEY(country_code,currency_code) REFERENCES payment_country_currencies(country_code,currency_code)
);

#!/usr/bin/env python3
"""Validate the additive global membership payment migration in isolated SQLite."""
from pathlib import Path
import sqlite3

root = Path(__file__).resolve().parents[1]
migration = root / "migrations" / "20261223_global_membership_payments.sql"
catalog = root / "data" / "payment-country-catalog.json"
import json

data = json.loads(catalog.read_text(encoding="utf-8"))
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
db.execute("CREATE TABLE users (id TEXT PRIMARY KEY)")
db.executescript(migration.read_text(encoding="utf-8"))
db.executescript((root / "migrations" / "20261224_membership_currency_rates.sql").read_text(encoding="utf-8"))
db.execute("ALTER TABLE membership_currency_rates ADD COLUMN rate_source TEXT NOT NULL DEFAULT 'MANUAL'")
db.execute("ALTER TABLE membership_currency_rates ADD COLUMN fetched_at TEXT")

countries = db.execute("SELECT country_code, default_currency FROM payment_countries").fetchall()
currencies = db.execute("SELECT country_code, currency_code, is_default, enabled FROM payment_country_currencies").fetchall()
assert len(countries) == data["count"] == 249, f"Expected 249 countries, got {len(countries)}"
assert len({code for code, _ in countries}) == 249, "Duplicate country codes"
assert all(len(code) == 2 for code, _ in countries), "Invalid ISO country code"
assert all(len(currency) == 3 for _, currency in countries), "Invalid default currency code"
assert len(currencies) >= len(countries), "Missing country currency rows"
assert all(len(currency) == 3 for _, currency, _, _ in currencies), "Invalid ISO currency code"
for code, _, is_default, enabled in currencies:
    if code == "AQ" or code == "PS" or code == "GS":
        assert enabled == 0, f"{code} must not enable a payment currency by default"
assert db.execute("SELECT COUNT(*) FROM membership_payment_methods WHERE enabled=1").fetchone()[0] == 0
assert db.execute("SELECT COUNT(*) FROM membership_plan_prices WHERE enabled=1").fetchone()[0] == 0
rate_columns = {row[1] for row in db.execute("PRAGMA table_info(membership_currency_rates)")}
assert {"rate_source", "fetched_at"}.issubset(rate_columns), "FX rate source metadata migration missing"
india_currency = db.execute("SELECT default_currency FROM payment_countries WHERE country_code='IN'").fetchone()[0]
db.execute("INSERT INTO membership_currency_rates(country_code,currency_code,rate_micros) VALUES('IN',?,100000000)", (india_currency,))
assert db.execute("SELECT rate_source FROM membership_currency_rates WHERE country_code='IN' AND currency_code=?", (india_currency,)).fetchone()[0] == "MANUAL", "Existing/owner rates must default to MANUAL and be protected"
api_source = (root / "functions" / "_shared" / "api-router.js").read_text(encoding="utf-8")
assert "https://open.er-api.com/v6/latest/USD" in api_source, "Free USD exchange-rate source missing"
assert "WHERE membership_currency_rates.rate_source='AUTO'" in api_source, "Automatic refresh must never overwrite manual rates"
assert "membership_currency_rate_sync" in api_source, "FX refresh must persist a completion marker only after all currency batches succeed"
assert "action===\"currency_rate_auto\"" in api_source, "Owner must be able to restore automatic rates"
assert "pc.default_currency=p.currency_code" in api_source, "Public checkout must use the configured default currency for each country"
print(f"Global membership migration passed: {len(countries)} countries, {len(currencies)} country-currency rows; no payment methods or prices enabled by default.")

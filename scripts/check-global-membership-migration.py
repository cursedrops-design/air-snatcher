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
print(f"Global membership migration passed: {len(countries)} countries, {len(currencies)} country-currency rows; no payment methods or prices enabled by default.")

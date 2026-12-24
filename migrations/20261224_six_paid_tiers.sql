-- Apply once to air-snatcher-db after the global membership migrations.
-- Back up first. Existing requests and country-specific prices are preserved.
ALTER TABLE membership_payment_requests ADD COLUMN billing_period TEXT NOT NULL DEFAULT 'MONTHLY' CHECK(billing_period IN ('MONTHLY','YEARLY'));
UPDATE membership_payment_requests SET billing_period=COALESCE((SELECT p.billing_period FROM membership_plan_prices p WHERE p.country_code=membership_payment_requests.country_code AND p.currency_code=membership_payment_requests.currency_code AND p.plan_key=membership_payment_requests.plan_key AND p.billing_period='YEARLY'),'MONTHLY');
INSERT INTO membership_global_base_prices(plan_key,amount_minor,currency_code,billing_period) VALUES
('PRIME',6900,'USD','MONTHLY'),
('PREMIUM',120000,'USD','MONTHLY'),
('PREMIUM_PLUS',800000,'USD','MONTHLY'),
('ULTIMATE_PREMIUM',2500000,'USD','MONTHLY'),
('ULTRA_ULTIMATE_PREMIUM',4500000,'USD','MONTHLY'),
('PREMIUM_PLUS_PLUS',7083300,'USD','MONTHLY')
ON CONFLICT(plan_key) DO UPDATE SET amount_minor=excluded.amount_minor,currency_code='USD',billing_period='MONTHLY',updated_at=CURRENT_TIMESTAMP;
-- Prime is a new paid plan; do not alter existing user entitlements.
INSERT OR IGNORE INTO plan_catalog(plan_key,display_name,limits_json,active) VALUES('PRIME','Prime','{"campaigns":1,"creator_slots":2,"applications_monthly":2,"coin_multiplier":1,"tasks":2,"connected_social_accounts":2}',1);
UPDATE plan_catalog SET display_name=CASE plan_key WHEN 'PREMIUM' THEN 'Premium' WHEN 'PREMIUM_PLUS' THEN 'Premium Plus' WHEN 'ULTIMATE_PREMIUM' THEN 'Ultimate Premium' WHEN 'ULTRA_ULTIMATE_PREMIUM' THEN 'Ultra Ultimate Premium' WHEN 'PREMIUM_PLUS_PLUS' THEN 'Premium Plus Plus' ELSE display_name END WHERE plan_key IN ('PREMIUM','PREMIUM_PLUS','ULTIMATE_PREMIUM','ULTRA_ULTIMATE_PREMIUM','PREMIUM_PLUS_PLUS');
-- Local prices are owner-configured, not automatically converted without a rate.
-- Existing yearly/custom local prices are not treated as monthly prices.

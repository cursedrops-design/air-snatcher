-- India INR membership prices aligned with the currently published AIR SNATCHER plan cards.
-- INR minor units are paise (1 INR = 100 paise).
-- Prices are enabled; payment methods remain Owner-configured and are NOT enabled here.
-- Run against the existing air-snatcher-db after the global membership tables are present.

INSERT INTO membership_plan_prices
  (id, country_code, currency_code, plan_key, amount_minor, billing_period, enabled, created_by, updated_by)
SELECT lower(hex(randomblob(16))), 'IN', 'INR', p.plan_key, p.amount_minor, p.billing_period, 1, NULL, NULL
FROM (
  SELECT 'PREMIUM' AS plan_key, 549900 AS amount_minor, 'MONTHLY' AS billing_period
  UNION ALL SELECT 'PREMIUM_PLUS', 2579900, 'MONTHLY'
  UNION ALL SELECT 'ULTIMATE_PREMIUM', 13999900, 'YEARLY'
  UNION ALL SELECT 'ULTRA_ULTIMATE_PREMIUM', 34999900, 'YEARLY'
  UNION ALL SELECT 'PREMIUM_PLUS_PLUS', 7000000000, 'YEARLY'
) AS p
WHERE EXISTS (
  SELECT 1 FROM payment_countries
  WHERE country_code = 'IN' AND enabled = 1
)
AND EXISTS (
  SELECT 1 FROM payment_country_currencies
  WHERE country_code = 'IN' AND currency_code = 'INR' AND enabled = 1
)
ON CONFLICT(country_code, currency_code, plan_key) DO UPDATE SET
  amount_minor = excluded.amount_minor,
  billing_period = excluded.billing_period,
  enabled = 1,
  updated_at = CURRENT_TIMESTAMP;

-- Verify the configured prices:
SELECT country_code, currency_code, plan_key, amount_minor, billing_period, enabled
FROM membership_plan_prices
WHERE country_code = 'IN' AND currency_code = 'INR'
ORDER BY plan_key;

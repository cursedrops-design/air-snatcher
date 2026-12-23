-- AIR SNATCHER: USD global membership price anchors.
-- Apply to the existing air-snatcher-db after 20261223_global_membership_payments.sql.
-- Amounts are USD cents. These are reference prices only; they do NOT enable checkout
-- in any country. Local checkout continues to use Owner-approved membership_plan_prices.
CREATE TABLE IF NOT EXISTS membership_global_base_prices (
  plan_key TEXT PRIMARY KEY,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  currency_code TEXT NOT NULL DEFAULT 'USD' CHECK(currency_code = 'USD'),
  billing_period TEXT NOT NULL CHECK(billing_period IN ('MONTHLY','YEARLY')),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO membership_global_base_prices(plan_key,amount_minor,currency_code,billing_period)
VALUES
  ('PREMIUM',6900,'USD','MONTHLY'),
  ('PREMIUM_PLUS',31900,'USD','MONTHLY'),
  ('ULTIMATE_PREMIUM',169900,'USD','YEARLY'),
  ('ULTRA_ULTIMATE_PREMIUM',424900,'USD','YEARLY'),
  ('PREMIUM_PLUS_PLUS',85000000,'USD','YEARLY')
ON CONFLICT(plan_key) DO UPDATE SET
  amount_minor=excluded.amount_minor,
  currency_code='USD',
  billing_period=excluded.billing_period,
  updated_at=CURRENT_TIMESTAMP;

-- Free Starter remains $0 and does not require a paid checkout price.
-- India local INR prices remain in membership_plan_prices and are not overwritten here.
-- Other countries must receive a saved local price and explicit Owner approval before checkout.
SELECT plan_key,amount_minor,currency_code,billing_period,updated_at
FROM membership_global_base_prices
ORDER BY CASE plan_key
  WHEN 'PREMIUM' THEN 1
  WHEN 'PREMIUM_PLUS' THEN 2
  WHEN 'ULTIMATE_PREMIUM' THEN 3
  WHEN 'ULTRA_ULTIMATE_PREMIUM' THEN 4
  WHEN 'PREMIUM_PLUS_PLUS' THEN 5
  ELSE 99 END;

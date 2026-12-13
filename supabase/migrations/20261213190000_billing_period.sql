-- Existing orders were quoted for 30 days.
ALTER TABLE token_monitor.tmr_orders
  ADD COLUMN billing_period text NOT NULL DEFAULT 'monthly'
    CHECK (billing_period IN ('monthly', 'annual'));

-- Persist the quoted discount so two payments cannot spend the same time twice.
ALTER TABLE token_monitor.tmr_orders
  ADD COLUMN credit_cents integer NOT NULL DEFAULT 0
  CHECK (credit_cents >= 0 AND (credit_cents = 0 OR plan = 'premium'));

DO $migration$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'token_monitor_app') THEN
    GRANT INSERT (credit_cents) ON token_monitor.tmr_orders TO token_monitor_app;
  END IF;
END
$migration$;

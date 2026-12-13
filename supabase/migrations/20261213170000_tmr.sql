CREATE TABLE token_monitor.tmr_orders (
  reference text PRIMARY KEY,
  user_id text NOT NULL REFERENCES token_monitor.auth_users(id),
  plan text NOT NULL CHECK (plan IN ('standard','premium')),
  payer text NOT NULL,
  destination text NOT NULL,
  units text NOT NULL,
  created_at bigint NOT NULL,
  signature text UNIQUE,
  valid_until bigint,
  CHECK ((signature IS NULL) = (valid_until IS NULL))
);
CREATE INDEX tmr_active ON token_monitor.tmr_orders(user_id, valid_until);
ALTER TABLE token_monitor.tmr_orders ENABLE ROW LEVEL SECURITY;
DO $migration$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'token_monitor_app') THEN
    GRANT SELECT, INSERT, UPDATE ON token_monitor.tmr_orders TO token_monitor_app;
    CREATE POLICY server_access ON token_monitor.tmr_orders FOR ALL TO token_monitor_app
      USING (current_user = 'token_monitor_app') WITH CHECK (current_user = 'token_monitor_app');
  END IF;
END
$migration$;

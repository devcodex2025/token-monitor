CREATE TABLE token_monitor.smart_money_follows (
  user_id text NOT NULL REFERENCES token_monitor.auth_users(id) ON DELETE CASCADE,
  wallet_address text NOT NULL,
  PRIMARY KEY (user_id, wallet_address)
);

ALTER TABLE token_monitor.smart_money_follows ENABLE ROW LEVEL SECURITY;

DO $migration$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'token_monitor_app') THEN
    GRANT SELECT, INSERT, DELETE ON token_monitor.smart_money_follows TO token_monitor_app;
    CREATE POLICY server_access ON token_monitor.smart_money_follows FOR ALL TO token_monitor_app
      USING (current_user = 'token_monitor_app') WITH CHECK (current_user = 'token_monitor_app');
  END IF;
END
$migration$;

CREATE TABLE token_monitor.premium_grants (
  user_id text PRIMARY KEY REFERENCES token_monitor.auth_users(id) ON DELETE CASCADE,
  granted_at bigint NOT NULL,
  reason text NOT NULL
);

CREATE TABLE token_monitor.demo_portfolio_imports (
  portfolio_id text NOT NULL REFERENCES token_monitor.demo_portfolios(id) ON DELETE CASCADE,
  session_id text NOT NULL,
  digest text NOT NULL,
  imported_count integer NOT NULL CHECK (imported_count BETWEEN 1 AND 12),
  created_at bigint NOT NULL,
  PRIMARY KEY (portfolio_id, session_id, digest)
);

ALTER TABLE token_monitor.premium_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE token_monitor.demo_portfolio_imports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON token_monitor.premium_grants, token_monitor.demo_portfolio_imports FROM PUBLIC;

DO $migration$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'token_monitor_app') THEN
    GRANT SELECT ON token_monitor.premium_grants TO token_monitor_app;
    GRANT SELECT, INSERT ON token_monitor.demo_portfolio_imports TO token_monitor_app;
    CREATE POLICY runtime_read ON token_monitor.premium_grants FOR SELECT TO token_monitor_app USING (true);
    CREATE POLICY runtime_read ON token_monitor.demo_portfolio_imports FOR SELECT TO token_monitor_app USING (true);
    CREATE POLICY runtime_insert ON token_monitor.demo_portfolio_imports FOR INSERT TO token_monitor_app WITH CHECK (true);

    REVOKE INSERT, UPDATE ON token_monitor.tmr_orders FROM token_monitor_app;
    GRANT INSERT (reference, user_id, plan, payer, destination, units, created_at, billing_period)
      ON token_monitor.tmr_orders TO token_monitor_app;
    GRANT UPDATE (signature, valid_until) ON token_monitor.tmr_orders TO token_monitor_app;
  END IF;
END
$migration$;

CREATE TABLE token_monitor.monitor_history_gate (
  singleton boolean PRIMARY KEY CHECK (singleton),
  lease_id uuid,
  available_at bigint NOT NULL DEFAULT 0 CHECK (available_at >= 0)
);

INSERT INTO token_monitor.monitor_history_gate (singleton) VALUES (true);

-- Usage survives account deletion and shared key rotation.
CREATE TABLE token_monitor.monitor_history_usage (
  id uuid PRIMARY KEY,
  account_hash text NOT NULL CHECK (account_hash ~ '^[0-9a-f]{64}$'),
  key_fingerprint text NOT NULL CHECK (key_fingerprint ~ '^[0-9a-f]{64}$'),
  credits integer NOT NULL CHECK (credits > 0),
  reserved_at bigint NOT NULL CHECK (reserved_at > 0)
);

CREATE INDEX monitor_history_usage_by_time ON token_monitor.monitor_history_usage (reserved_at);
CREATE INDEX monitor_history_usage_by_account ON token_monitor.monitor_history_usage (account_hash, reserved_at);

ALTER TABLE token_monitor.monitor_history_gate ENABLE ROW LEVEL SECURITY;
ALTER TABLE token_monitor.monitor_history_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON token_monitor.monitor_history_gate, token_monitor.monitor_history_usage FROM PUBLIC;

DO $migration$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'token_monitor_app') THEN
    GRANT SELECT, UPDATE (lease_id, available_at) ON token_monitor.monitor_history_gate TO token_monitor_app;
    GRANT SELECT, INSERT, DELETE ON token_monitor.monitor_history_usage TO token_monitor_app;
    CREATE POLICY server_access ON token_monitor.monitor_history_gate FOR ALL TO token_monitor_app
      USING (current_user = 'token_monitor_app') WITH CHECK (current_user = 'token_monitor_app');
    CREATE POLICY server_read ON token_monitor.monitor_history_usage FOR SELECT TO token_monitor_app
      USING (current_user = 'token_monitor_app');
    CREATE POLICY server_reserve ON token_monitor.monitor_history_usage FOR INSERT TO token_monitor_app
      WITH CHECK (current_user = 'token_monitor_app');
    CREATE POLICY server_expire ON token_monitor.monitor_history_usage FOR DELETE TO token_monitor_app
      USING (current_user = 'token_monitor_app'
        AND reserved_at <= floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint - 2678400000);
  END IF;
END
$migration$;

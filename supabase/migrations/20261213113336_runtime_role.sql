-- Supabase only. Local PostgreSQL uses peer authentication as the schema owner.
-- The application enforces NextAuth ownership before issuing server-side queries.
DO $migration$
DECLARE
  app_table record;
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'supabase_admin') THEN
    RETURN;
  END IF;
  CREATE ROLE token_monitor_app NOLOGIN NOINHERIT CONNECTION LIMIT 12;
  GRANT USAGE ON SCHEMA token_monitor TO token_monitor_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA token_monitor TO token_monitor_app;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA token_monitor TO token_monitor_app;
  FOR app_table IN SELECT tablename FROM pg_tables WHERE schemaname = 'token_monitor'
  LOOP
    EXECUTE format(
      'CREATE POLICY server_access ON token_monitor.%I FOR ALL TO token_monitor_app
       USING (current_user = %L) WITH CHECK (current_user = %L)',
       app_table.tablename, 'token_monitor_app', 'token_monitor_app'
    );
  END LOOP;
END
$migration$;

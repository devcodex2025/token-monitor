-- Times use UTC epoch milliseconds, as in token_observations.
CREATE TABLE token_monitor.radar_signals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  observed_at bigint NOT NULL CHECK (observed_at > 0),
  mint text NOT NULL,
  pool text NOT NULL,
  symbol text NOT NULL,
  rules text NOT NULL,
  source text NOT NULL,
  stage text NOT NULL CHECK (stage IN ('strict','expanded')),
  score smallint NOT NULL CHECK (score BETWEEN 0 AND 100),
  price_usd double precision NOT NULL CHECK (price_usd > 0),
  volume_24h_usd double precision NOT NULL CHECK (volume_24h_usd >= 0),
  reserve_usd double precision NOT NULL CHECK (reserve_usd > 0),
  evidence jsonb NOT NULL
);
CREATE UNIQUE INDEX radar_interval ON token_monitor.radar_signals
  (pool, mint, rules, (observed_at / 900000));
CREATE INDEX radar_recent ON token_monitor.radar_signals (observed_at DESC, id DESC);
CREATE INDEX radar_by_stage ON token_monitor.radar_signals (stage, observed_at DESC, id DESC);

CREATE TABLE token_monitor.radar_snapshots (
  signal_id bigint NOT NULL REFERENCES token_monitor.radar_signals(id),
  hours smallint NOT NULL CHECK (hours IN (1,4,6,24,168)),
  observed_at bigint NOT NULL,
  status text NOT NULL CHECK (status IN ('observed','pool_unavailable')),
  price_usd double precision CHECK (price_usd > 0),
  volume_24h_usd double precision CHECK (volume_24h_usd >= 0),
  reserve_usd double precision CHECK (reserve_usd >= 0),
  PRIMARY KEY (signal_id, hours),
  CHECK ((status = 'observed' AND price_usd IS NOT NULL) OR
    (status = 'pool_unavailable' AND price_usd IS NULL AND volume_24h_usd IS NULL AND reserve_usd IS NULL))
);

CREATE FUNCTION token_monitor.reject_radar_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'Radar history is append-only';
END;
$$;
CREATE TRIGGER immutable_signals BEFORE UPDATE OR DELETE OR TRUNCATE ON token_monitor.radar_signals
  FOR EACH STATEMENT EXECUTE FUNCTION token_monitor.reject_radar_mutation();
CREATE TRIGGER immutable_snapshots BEFORE UPDATE OR DELETE OR TRUNCATE ON token_monitor.radar_snapshots
  FOR EACH STATEMENT EXECUTE FUNCTION token_monitor.reject_radar_mutation();
ALTER TABLE token_monitor.radar_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE token_monitor.radar_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON token_monitor.radar_signals, token_monitor.radar_snapshots FROM PUBLIC;
REVOKE ALL ON SEQUENCE token_monitor.radar_signals_id_seq FROM PUBLIC;

DO $migration$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'token_monitor_app') THEN
    GRANT SELECT, INSERT ON token_monitor.radar_signals, token_monitor.radar_snapshots TO token_monitor_app;
    GRANT USAGE ON SEQUENCE token_monitor.radar_signals_id_seq TO token_monitor_app;
    CREATE POLICY server_access ON token_monitor.radar_signals FOR ALL TO token_monitor_app
      USING (current_user = 'token_monitor_app') WITH CHECK (current_user = 'token_monitor_app');
    CREATE POLICY server_access ON token_monitor.radar_snapshots FOR ALL TO token_monitor_app
      USING (current_user = 'token_monitor_app') WITH CHECK (current_user = 'token_monitor_app');
  END IF;
END
$migration$;

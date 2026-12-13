#!/usr/bin/env bash
# Local development only, using a private Unix socket and peer authentication.
set -euo pipefail
umask 077
root="${XDG_DATA_HOME:-$HOME/.local/share}/token-monitor"
export PATH="$root/runtime/bin:$PATH"
export PGHOST="$root" PGPORT=55438 PGDATABASE=token_monitor
mkdir -p "$root"
case "${1:-start}" in
  start)
    if [[ ! -f "$root/cluster/PG_VERSION" ]]; then
      initdb -D "$root/cluster" --no-locale -E UTF8 --auth-local=peer --auth-host=reject >/dev/null
    fi
    if ! pg_ctl -D "$root/cluster" status >/dev/null; then
      pg_ctl -D "$root/cluster" -l "$root/postgres.log" -o "-c listen_addresses='' -k $root -p $PGPORT" start
    fi
    if ! psql -X -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname='token_monitor'" | grep -qx 1; then
      createdb token_monitor
    fi
    if ! psql -X -Atc "SELECT 1 FROM pg_namespace WHERE nspname='token_monitor'" | grep -qx 1; then
      psql -X -1 -v ON_ERROR_STOP=1 -f "$(dirname "$0")"/../supabase/migrations/*_token_monitor.sql >/dev/null
    fi
    printf 'DATABASE_URL=postgresql:///token_monitor?host=%s&port=%s\n' "$PGHOST" "$PGPORT"
    ;;
  stop) pg_ctl -D "$root/cluster" stop ;;
  *) echo 'Usage: local-postgres.sh [start|stop]' >&2; exit 2 ;;
esac

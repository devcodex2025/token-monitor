# PostgreSQL and Supabase

The server uses PostgreSQL for identities, wallet challenges, favorites, stock records, alerts, observations and paper portfolios. NextAuth remains the session provider. The database URL belongs only in the server environment. The application does not need a Supabase browser key or a public Data API.

## Local development

Use PostgreSQL 17 with the PostgreSQL client utilities installed. On Linux, `bash scripts/local-postgres.sh start` initializes a private Unix socket cluster under `$XDG_DATA_HOME/token-monitor` (default `~/.local/share/token-monitor`), creates the development database and applies the initial schema. It prints a local `DATABASE_URL` for `.env.local`. The script uses binaries under `runtime/bin` in that directory if available, otherwise it uses the system PATH. Run the same start command after a reboot. Stop the cluster with `bash scripts/local-postgres.sh stop`.

For an existing PostgreSQL installation, create an empty database and apply the SQL files in `supabase/migrations` in filename order, each inside one transaction. Configure `DATABASE_URL` to connect as the schema owner. The migration sets a transaction-local search path. Do not run it statement by statement. The app never creates tables during requests.

## Legacy SQLite import

Stop writers, back up the complete SQLite directory, including WAL files, and start with empty PostgreSQL tables. Use Node 22 and run `node --env-file=.env.local --import tsx scripts/import-sqlite.ts data`. The importer opens the four legacy files read-only, copies supported columns, checks counts and rolls back on failure. Old cent-only records remain readable. Authentication sessions and wallet nonces are deliberately excluded. Keep original files for rollback. SQLite is only used by the import tool and its test.

## Hosted Supabase

Use a dedicated project. Apply the same migrations to the empty target with a direct or session connection. The private `token_monitor` schema uses row-level security with no anonymous or authenticated browser policies. Local development uses the schema owner. On Supabase the runtime role migration creates a dedicated role named `token_monitor_app` without login. Provision its password and enable login separately. Its role-specific RLS policies allow server-side data operations in the private schema. Keep administrative migrations and transfers on the owner connection. The API derives the user from NextAuth and enforces per-owner access. Do not expose this schema via the Data API.

For serverless runtime use the project's [Supabase transaction pooler](https://supabase.com/docs/guides/database/connecting-to-postgres) URL and TLS in the server's `DATABASE_URL`. The app uses parameterized queries without named prepared statements and a small connection pool. Configure the authentication origin and credentials as described in [Google setup](GOOGLE_OAUTH.md). Serverless deployments still need a persistent worker or an external scheduler for reliable background checks.

The Vercel function region is Frankfurt (`fra1`) to keep requests near the Supabase project in `eu-central-1`. Configure `DATABASE_URL` as a sensitive Production variable. Use the Transaction pooler URI from the project’s Connect dialog, with its database password URL-encoded and TLS enabled. For the dedicated runtime role the pooler username is `token_monitor_app.<project-ref>`. Set `DATABASE_CA_CERT` to the raw multiline PEM root certificate from [Supabase SSL settings](https://supabase.com/docs/guides/platform/ssl-enforcement). The app verifies the certificate chain and host name. Keep local socket paths and preview credentials out of production. Deploy again after any change to environment variables.

## Optional data transfer

For a **new, empty** destination with the same migration version, stop application writes and workers. Provide the source `DATABASE_URL` and destination `TARGET_DATABASE_URL` through the private shell environment. Use direct or session connections for migration work.

```bash
node --import tsx scripts/transfer-postgres.ts
node --import tsx scripts/transfer-postgres.ts --commit
```

The first command copies data inside a transaction, verifies counts and rolls back. The second commits. Both refuse a populated destination and omit wallet challenges and auth sessions. The source stays read-only. Use the commit command only for an approved destination and data set. Skip transfer entirely for a fresh production launch. Remove migration-only credentials from the environment afterwards.

## Tests

The database tests create and remove their own randomly named databases using a local role with CREATEDB. Set `TEST_DATABASE_URL` to a local PostgreSQL connection (the local socket URL works). Do not use the production connection for tests. HTTP and Chrome integration tests require a separate running server on port 3100 pointed to a disposable database. They create test accounts and simulated trades.

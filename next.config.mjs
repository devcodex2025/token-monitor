// Preview builds may use only the explicitly approved isolated test project.
// This check never prints connection details or contacts the database.
if (process.env.VERCEL_ENV === 'preview') {
  const reject = () => { throw new Error('Isolated preview configuration required'); };
  if (process.env.TOKEN_MONITOR_PREVIEW_ISOLATED !== '1'
      || process.env.DEMO_ORDER_WORKER_ENABLED !== '0'
      || process.env.TMR_RECIPIENT?.trim()) reject();
  let database;
  try { database = new URL(process.env.DATABASE_URL ?? ''); } catch { reject(); }
  const project = 'pyqvwryeucvjcbfmczyd';
  // pg accepts query-string host/user overrides, so allow only connection tuning.
  for (const key of database.searchParams.keys()) {
    if (!['sslmode', 'ssl', 'pgbouncer', 'connection_limit', 'pool_timeout'].includes(key)) reject();
  }
  let username;
  try { username = decodeURIComponent(database.username); } catch { reject(); }
  const direct = database.hostname === `db.${project}.supabase.co`;
  const pooled = database.hostname.endsWith('.pooler.supabase.com')
    && username.endsWith(`.${project}`);
  if (!['postgres:', 'postgresql:'].includes(database.protocol)
      || !(direct || pooled) || database.pathname !== '/postgres') reject();
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  async redirects() {
    return [{ source: '/analytics/stocks', destination: '/stocks', permanent: true }];
  },
  // Runtime state must never become part of a standalone deployment.
  outputFileTracingExcludes: {
    '**': ['**/*.sqlite*', './env/**/*'],
  },
  reactStrictMode: true,
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'ipfs.io' },
      { protocol: 'https', hostname: 'arweave.net' },
      { protocol: 'https', hostname: 'shdw-drive.genesysgo.net' },
      { protocol: 'https', hostname: 'cf-ipfs.com' },
      { protocol: 'https', hostname: 'nftstorage.link' },
      { protocol: 'https', hostname: 'pump.fun' },
      { protocol: 'https', hostname: 'gateway.pinata.cloud' },
      { protocol: 'https', hostname: 'raw.githubusercontent.com' },
      { protocol: 'https', hostname: 'img.raydium.io' },
      { protocol: 'https', hostname: 'cryptologos.cc' },
      { protocol: 'https', hostname: 'static.okx.com' },
      { protocol: 'https', hostname: 'jup.ag' },
      { protocol: 'https', hostname: 'coin-images.coingecko.com' },
      { protocol: 'https', hostname: 'assets.coingecko.com' }
    ],
  },
  webpack: (config) => {
    config.externals.push({
      'utf-8-validate': 'commonjs utf-8-validate',
      'bufferutil': 'commonjs bufferutil',
    })
    return config
  },
}

export default nextConfig

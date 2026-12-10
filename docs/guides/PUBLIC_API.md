# Public Analytics API

The public API is read-only and versioned under `/api/v1`. It serves public market/onchain data; it does not expose a CoinGecko or Helius credential. Responses are subject to upstream provider coverage and availability.

## Discovery

`GET /api/v1/analytics/discovery`

Optional query parameters:

| Parameter | Default | Description |
|---|---:|---|
| `minLiquidity` | `15000` | Minimum pool reserve in USD; positive finite number |
| `maxLiquidity` | `500000` | Maximum pool reserve in USD; must exceed `minLiquidity` |
| `refresh` | — | Set to `1` to bypass the in-memory result cache |

Example:

```bash
curl 'https://your-host.example/api/v1/analytics/discovery?minLiquidity=25000&maxLiquidity=300000'
```

The response contains `apiVersion`, `data.signals`, `data.candidates`, `meta`, and `coverage`. Candidate records include the mint, pool, source, score, criteria, and provider-observed metrics. `meta.dataSource` and `coverage` describe the actual source and sample; the endpoint does not imply market-wide coverage.

Successful responses advertise `X-API-Version: 1` and `Cache-Control: public, s-maxage=60, stale-while-revalidate=120`. Invalid bounds return HTTP 400. Provider errors preserve an upstream status when available.

## Token intelligence

`GET /api/v1/tokens/{mint}`

Returns token and pool metrics, available OHLCV, supported period availability, and source/coverage metadata. Add `?period=12h`, `?period=7d`, or `?period=30d` to select hourly or daily candles; the default is `12h`. Invalid mint addresses or periods return HTTP 400. Missing provider data is not fabricated. Successful responses include `apiVersion: "1"` and the `X-API-Version` header.

### Snapshot export

`GET /api/v1/tokens/{mint}/export?format=csv` downloads a CSV snapshot. Use `format=json` for a versioned JSON envelope. Both formats contain current public token metrics, provider source, and generation time; they do not include wallet balances. CSV text is escaped and neutralized against spreadsheet formula cells.

## Market events

`GET /api/v1/analytics/events`

Returns current rule-based observations derived from the same recent Solana pool sample used by discovery. Event types include strong accumulation, buy pressure, volume acceleration, and 6-hour price extension. `coverage.historical` is `false`: these are sample-time observations, not a persisted event history or real-time alert subscription.

## CLI

The `analytics` npm script returns the same versioned discovery data envelope as JSON:

```bash
npm run analytics -- discovery --json
npm run analytics -- discovery --json --refresh --min-liquidity 25000 --max-liquidity 300000
```

The command writes JSON to stdout and errors to stderr with a non-zero exit code. Configure CoinGecko credentials through server-side environment variables when using a keyed plan; credentials are never included in the output.

## Embeddable widgets

Discovery is available at `/embed/discovery`; a single-token widget is available at `/embed/token/{mint}`. Either can be embedded as a same-origin or third-party iframe:

```html
<iframe
  src="https://your-host.example/embed/discovery"
  title="Token Monitor Solana discovery"
  width="480"
  height="420"
  loading="lazy"
  referrerpolicy="no-referrer"
></iframe>
```

The widget uses the versioned public discovery API, displays provider attribution and sample time, and shows provider errors instead of replacing them with example data.

For a token-specific card, set the iframe URL to `https://your-host.example/embed/token/{mint}`.

## Shareable token research

`/share/token/{mint}` renders a server-generated current token snapshot with Open Graph/Twitter metadata and an image at `/share/token/{mint}/opengraph-image`. It provides CSV and JSON downloads through the snapshot export endpoint. The page intentionally labels values as a current provider snapshot; it does not imply historical persistence.

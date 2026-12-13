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

Returns token and pool metrics, available OHLCV, supported period availability, and source/coverage metadata. Add `?period=12h`, `?period=7d`, or `?period=30d` to select hourly or daily candles; the default is `12h`. Candles use the requested mint within the primary pool and USD prices. `ohlcvCoverage` gives the number of unique, valid candles received inside the requested window, expected count, interval in seconds, current bucket start in Unix seconds and status (`complete`, `partial` or `unavailable`). The window includes the current, possibly unfinished bucket. The legacy `periods` field indicates whether any candles are available. Out-of-window, duplicate and malformed candles are excluded. The optional `meta.ohlcvFetchedAt` timestamp refers to the candle response, separate from the market, pool and simple price times. Invalid mint addresses or periods return HTTP 400. Missing fields may retain legacy numeric placeholders; consult the associated `availability` flags before displaying or using those fields. Successful responses include `apiVersion: "1"` and the `X-API-Version` header.

### Snapshot export

`GET /api/v1/tokens/{mint}/export?format=csv` downloads a CSV snapshot. Use `format=json` for a versioned JSON envelope. Both formats contain current public token metrics, provider source, generation time and token/pool/simple price fetch timestamps (ISO dates in CSV and Unix milliseconds in JSON). Missing timestamps are blank in CSV or null in JSON. They exclude wallet balances. CSV text is escaped and neutralized against spreadsheet formula cells.

### Observation coverage

`GET /api/v1/tokens/{mint}/coverage` checks this application's collected positive-price samples over the last 24 hours, with a default two-hour maximum gap. Optional `days` selects a window of 1–365 whole days ending at the server time or at `to`. An explicit `from` overrides its start. `from`, `to`, and `maxGapMs` accept Unix milliseconds within the bounds enforced by the endpoint. The response contains source names, first/last timestamps, sample count, largest gap and `complete`. A first/last price change and sampled range appear only when the coverage check passes. These samples are collected on application requests and are not continuous history; their high and low are not market extrema.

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

## Wallet profile response changes

`POST /api/cg/wallet-profile` preserves the default all-sections response. Optional `section` selects one of `balances`, `trades`, `transfers`, or `pnl`; trades/transfers use `tradeCursor`/`transferCursor`, while `balancePage` and `pnlPage` are positive page numbers. Available sections include `fetchedAt` and `cached`; missing provider numbers and raw amounts are `null`, not zero. A section failure does not invalidate the other sections.

## Demo portfolio price precision

Authenticated portfolio quote, order, position, trade and CSV responses add exact `priceUsd`, `executionPriceUsd`, `averageEntryPriceUsd`, `currentPriceUsd`, `limitPriceUsd` or `stopPriceUsd` fields where applicable. Token unit prices have up to 12 fractional USD digits; cash, costs and PnL remain integer cents. Legacy price-in-cents fields may be `null` when rounding would materially misstate a price. Trades whose total rounds below one cent are rejected. Imported cent-only SQLite rows remain readable.

## Wallet audit pagination

`POST /api/cg/wallet-audit` accepts an optional nonnegative `offset` to load bounded pages of up to 60 fungible holdings. The additive `meta` fields report total/page coverage, `nextOffset`, the number selected for deep pool enrichment, and the token-market fetch timestamp. Probable one-of-one NFTs are excluded. Balances and holdings can change between pages.

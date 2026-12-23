# Internal Linking Plan

## Hub-and-spoke graph
Hubs (high-value, 3–5 links each):
- `/` → /analytics, /stocks, /guides (RelatedLinks)
- `/guides` → each guide → /monitor, /early-radar, /compare (guide.tool)
- `/stocks` → /stocks/compare, /stocks/analytics, /stocks/issuers (via RelatedLinks)
- `/compare` → /analytics/discovery, /guides/pool-liquidity

## Spoke targets (guides & tools)
- `/guides/solana-token-mint` → /monitor, /tmr, /guides
- `/guides/buying-pressure` → /early-radar, /analytics/events, /guides
- `/guides/pool-liquidity` → /compare, /analytics, /guides

## Anchor text guidance
- Natural, descriptive, no "read more"; mix of exact-phrase and varied anchors (mint address, buying pressure, pool liquidity).
- Avoid keyword stuffing; keep ≤ 1 primary phrase per link within a guide.

## Integrity
- No broken internal links found at audit time (all `RelatedLinks` targets exist in the page map).
- `BreadcrumbList` schema emitted on guide pages; `WebSite` + `WebApplication` on `/`; `WebPage`/`Article` on other pages (SearchGraph).
- `noindex`: personal/dynamic pages. `index`: 15 public pages (VERCEL_ENV !== 'preview').

## Priority weighting
- Commercial (/pricing, /stocks/compare, /compare): 2 link-in from hubs.
- GEO-key (guides): 1 link-in from /guides hub + tool call-outs.

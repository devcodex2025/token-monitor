# Performance & Speed Optimization Report

## Current state (code-based audit)
- `next.config.mjs`: `output: 'standalone'`, `reactStrictMode`, `images.remotePatterns` for CoinGecko/ipfs hosts; `experimental.instrumentationHook`; strict `outputFileTracingExcludes`.
- `layout.tsx`: single Google font `Inter` (latin + cyrillic), no `font-display: swap` config, no preload.
- `app/page.tsx` + guides: static SSG (`dynamicParams = false`, `generateStaticParams`). No `next/dynamic` for below-fold components.
- `app/page.tsx` imports `SearchGraph` only (no heavy client components above the fold).
- `sharp` in deps — image optimization at build.

## Findings & recommendations
| Area | Status | Action |
|---|---|---|
| Images | Inline `<img>`/`next/image` usage in components | Audit for `next/image` with `sizes`/`width`/`height`; convert dashboard thumbnails |
| Fonts | Inter via `next/font/google` | Constrain subset to latin; add `display: 'swap'`; do NOT preload on mobile-first pages |
| CSS | `commerce.css`, `orange.css`, `globals.css` global | Critical CSS for above-fold; defer `orange.css`/`commerce.css` |
| JS | No explicit code splitting in `next.config.mjs` | Use `next/dynamic` for below-fold modules; tree-shake unused deps (`d3-shape`, `thinking-orbs`) |
| Cache | No explicit headers in `next.config.mjs` | Add `cache-control` for static assets (immutable, 1y) and `vercel` default for API |
| SSR/SSG | Public pages SSG; personal pages dynamic | Keep SSG; no ISR needed |
| LCP | Dashboard above-fold hero — heavy above-fold JS | Defer `GoogleAnalytics`, `Preloader`, animation below the fold |
| CLS | Preloader `PreloaderPanel` renders below fold | Lazy-load; never render on server |

## Top 3 quick wins
1. Convert full-page `<img>` to `next/image` (dashboard banner, guides hero).
2. `font-display: swap` for `Inter`.
3. `next/dynamic` for `Workspace` / `SearchGraph` below the fold.

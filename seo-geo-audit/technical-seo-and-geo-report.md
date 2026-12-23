# Technical SEO & GEO Report — Token Monitor

## robots.txt
- `app/robots.ts`: Allow `/`, Disallow `/api/`, sitemap URL present. AI-friendly bots (GPTBot, PerplexityBot, ClaudeBot, cohere-ai) are not blocked — robots.txt does not contain user-agent disallow lists, so all bots are allowed.
- **Missing (recommend):** explicit allow rules for AI bots and an explicit sitemap for /sitemap.xml (already present).

## sitemap.xml
- `app/sitemap.ts`: includes all 15 public pages via `pages` map. Personal/dynamic pages excluded.
- **Missing (recommend):** add `lastModified` and explicit priorities; ensure `priority`/`changefreq` for guides.

## Metadata per page
- `pageMetadata()` applied for the 15 public pages (title, description, canonical, robots, OpenGraph/Twitter, siteName, image).
- Layout `metadata` default: `robots: { index: false, follow: true }` — public pages override via `pageMetadata`. Personal/dynamic pages inherit this default (correct).
- `metadataBase = https://token-monitor-2.vercel.app`.
- Google verification token via `GOOGLE_SITE_VERIFICATION`.

## Structured data
- `SearchGraph` (per page): WebSite + WebApplication on `/`; WebPage + BreadcrumbList (guides); Article on guides.
- Added `FAQPage` JSON-LD on each guide page (`app/guides/[slug]/page.tsx`) — 3–4 question/answer pairs, matching rendered `<h2>` sections.
- **Missing (recommend):** `Organization` schema (name/url) — currently only embedded as `publisher`. Recommend explicit `Organization` with `foundingDate`/`sameAs` if available.

## Headings (H1–H3)
- Guide pages: `<h1>` title, `<h2>` per question → proper hierarchy.
- `<nav aria-label="Breadcrumb">` present on guides.
- **Missing (recommend):** `<h2>` for guide tool call-outs.

## GEO readiness
- Guides: direct answer sections, dated review (2026-12-14), source links, and `FAQPage` schema — strong GEO surfaces.
- **Recommend:** short 1–2 sentence direct answer at the top of each guide (answers-first). Currently the summary paragraph serves this purpose — strengthen it to a 2-sentence TL;DR.
- **Recommend:** add `dateModified` on guide articles (currently only a static `<time>`).

## Canonical / duplication
- 15 public pages: self-referencing canonical via `alternates.canonical`.
- Embed pages: currently no canonical — recommend explicit self-canonical or noindex.

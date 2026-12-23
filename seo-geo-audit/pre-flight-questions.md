# Pre-flight questions & assumptions

## Missing/undetermined inputs
- **Domain/region**: single-language EN site, origin `https://token-monitor-2.vercel.app` (set in `lib/search.ts`). No locales/hreflang needed.
- **Analytics/GSC**: not available at audit time; no traffic metrics are asserted.
- **URL/template changes**: no URL restructuring allowed (personal/dynamic pages preserved).
- **Preview indexes**: `VERCEL_ENV !== 'preview'` gates indexing in `pageMetadata`.

## Default assumptions
- `/` is the site hub; public guide/tool pages are indexed, personal/dynamic pages are not.
- GEO: AI engines cite clear Q&A, definitions, and dated sources; guides are the strongest GEO surfaces.

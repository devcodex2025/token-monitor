# Google Analytics 4 for Token Monitor

Use the Google Analytics property that owns the website data for Token Monitor. In Admin, select or create a Web data stream for `https://token-monitor-2.vercel.app` and copy its Measurement ID (`G-…`). [Google Analytics setup](https://support.google.com/analytics/answer/9304153)

Turn off Enhanced measurement for this stream. Token Monitor sends its own `page_view` events for supported public pages, so automatic history and site-search measurement would send duplicate views or include free-text queries. [Google Analytics page views](https://developers.google.com/analytics/devguides/collection/ga4/views)

Set `NEXT_PUBLIC_GA_MEASUREMENT_ID` for Vercel Production and redeploy. Keep it empty for local development, or use a separate test stream. The app skips Vercel previews. The deployed pages report normalized routes and titles. Search parameters, hashes, wallet and mint addresses, and login or account page views are excluded. Token and stock detail views are grouped by page type.

Open the production site and navigate between two public pages. In GA4 Realtime or DebugView, check for one `page_view` per navigation. Verify that a token detail URL appears under `/tokens/detail` and a filtered Discovery URL appears under `/analytics/discovery` without its query. [Google Analytics SPA verification](https://developers.google.com/analytics/devguides/collection/ga4/single-page-applications)

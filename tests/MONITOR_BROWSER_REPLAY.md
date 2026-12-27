# Monitor browser replay without a server

The existing `verify_monitor_access_browser.mjs` accepts an optional external
`TEST_MONITOR_ASSET_FIXTURE` JSON file for the recovery subset. This runs the
actual deployed client bundle using Playwright route fulfillment, without a
local HTTP listener, provider requests, or deployment credentials in the browser.
The default local-server mode is unchanged.

Fixture format:

```json
{
  "deployment": "record-the-deployment-id",
  "source": "record-the-full-40-character-git-sha",
  "documentPath": "/monitor",
  "html": "anonymous deployed /monitor HTML",
  "assets": {
    "/_next/static/chunks/example.js": {
      "contentType": "application/javascript",
      "body": "unmodified deployed JavaScript"
    }
  }
}
```

Capture the anonymous HTML and its referenced `/_next/static/` JS/CSS bodies
through the authorized deployment connector. Keep the fixture outside Git.
Never retain response headers, cookies, share URLs, or authenticated page data.
Record the source/deployment and fixture SHA256 in the external task receipt.
Confirm source equivalence for the Monitor client and its dependencies before
using an older deployed artifact to verify current client behavior.

PowerShell (substitute the local fixture and installed Chrome paths):

```powershell
$env:TEST_MONITOR_ASSET_FIXTURE = 'C:/path/monitor-preview-browser-fixture.json'
$env:TEST_CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
$env:TEST_QUOTA_RECOVERY_ONLY = '1'
node tests/verify_monitor_access_browser.mjs
```

This mode requires a loopback synthetic origin and the recovery-only flag.
All API responses are existing explicit fixtures. External requests and any
missing static assets are aborted; there is no server/network fallback.
The suite checks quota-retry terminal states, live cooldown/reset/manual Stop,
and shared history cursor progress in both themes at390/1365px.

This verifies hydrated client behavior only. It does not verify hosted sessions,
server APIs, real-provider data, provider quotas, pricing, or a fresh application
build from the current full source. Keep those release gates separate.

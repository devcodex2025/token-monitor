import assert from 'node:assert/strict';
import { formatUsd, snapshotTimes } from '../lib/tokenDisplay';
assert.equal(formatUsd(0, true), '$0.00');
assert.equal(formatUsd(0, false), 'N/A');
assert.equal(formatUsd(null), 'N/A');
assert.equal(formatUsd(1e-9), '$1.000e-9');
assert.equal(snapshotTimes({}), 'Fetch time unavailable');
assert.equal(snapshotTimes({ poolFetchedAt: 5000, tokenFetchedAt: 2000 }), 'Fetched 1970-01-01 00:00:02 – 1970-01-01 00:00:05 UTC');
console.log('Zero, unavailable, small price and snapshot time checks passed');

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { session, quarter } from '../lib/stockSessions';
import { afterHours } from '../lib/afterHours';
const bar = (stamp: string, price: number) => ({ time: Date.parse(stamp), volume: 10, price });
test('core session uses New York DST and excludes weekends, holidays and unsupported years', () => {
  const phase = (s: string) => session(Date.parse(s)).phase;
  assert.equal(phase('2026-03-06T13:30Z'),'Before open');
  assert.equal(phase('2026-03-09T13:30Z'),'Regular');
  assert.equal(phase('2026-07-03T15:30Z'),'Closed');
  assert.equal(phase('2026-11-28T15:30Z'),'Closed');
  assert.equal(phase('2030-01-04T16:00Z'),'Unknown');
});
test('early close to next open spans the holiday weekend and counts only available volume', () => {
  const a = bar('2026-12-24T18:00Z',100);
  const b = bar('2026-12-28T14:30Z',105);
  const report = afterHours([a,b]);
  assert.equal(report.windows.length,1);
  assert.equal(report.windows[0].change?.toFixed(1),'5.0');
  assert.equal(report.windows[0].volume,10);
  assert.equal(report.windows[0].expected,(b.time-a.time)/quarter);
  assert.equal(report.counts.Regular,1);
});
test('no substitution when the scheduled boundary has no trade', () => {
  const report = afterHours([bar('2026-12-28T20:45Z',100),bar('2026-12-29T14:45Z',105)]);
  assert.equal(report.windows[0].change,null);
  assert.equal(report.windows[0].volume,null);
  assert.deepEqual(afterHours([]).windows,[]);
});

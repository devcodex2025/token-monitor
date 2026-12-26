import { createHash, randomUUID } from 'node:crypto';
import { postgres } from './postgres';

const HISTORY_CALL_CREDITS = 100;
const ACCOUNT_WINDOW_MS = 24 * 60 * 60 * 1000;
const SHARED_WINDOW_MS = 31 * ACCOUNT_WINDOW_MS;
const UPSTREAM_LEASE_MS = 30_000;
const UPSTREAM_GAP_MS = 1000;

type QuotaFailure =
  | { code: 'MONITOR_QUOTA_UNAVAILABLE' }
  | { code: 'MONITOR_QUOTA_EXCEEDED'; scope: 'account' | 'shared'; retryAfterSeconds: number }
  | { code: 'MONITOR_RATE_LIMITED'; retryAfterSeconds: number };

export class MonitorHistoryQuotaError extends Error {
  constructor(readonly failure: QuotaFailure) {
    super(failure.code);
  }
}

function unavailable() {
  return new MonitorHistoryQuotaError({ code: 'MONITOR_QUOTA_UNAVAILABLE' });
}

function parseCap(value: string | undefined, max: number) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < HISTORY_CALL_CREDITS || parsed > max || String(parsed) !== value) throw unavailable();
  return parsed;
}

function retryAfter(ms: number) {
  return Math.max(1, Math.ceil(ms / 1000));
}

function fingerprint(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

async function budgetFailure(
  scope: 'account' | 'shared', accountHash: string | null, cap: number, windowMs: number, now: number,
): Promise<QuotaFailure | undefined> {
  const cutoff = now - windowMs;
  const { used } = await postgres.prepare(`
    SELECT COALESCE(sum(credits), 0) AS used
    FROM token_monitor.monitor_history_usage
    WHERE reserved_at > ? AND (?::text IS NULL OR account_hash = ?)
  `).get(cutoff, accountHash, accountHash) as { used: number };
  const excess = used + HISTORY_CALL_CREDITS - cap;
  if (excess <= 0) return;

  const next = await postgres.prepare(`
    SELECT reserved_at FROM (
      SELECT reserved_at, sum(credits) OVER (ORDER BY reserved_at) AS expired_credits
      FROM token_monitor.monitor_history_usage
      WHERE reserved_at > ? AND (?::text IS NULL OR account_hash = ?)
    ) AS usage
    WHERE expired_credits >= ?
    ORDER BY reserved_at
    LIMIT 1
  `).get(cutoff, accountHash, accountHash, excess) as { reserved_at: number } | undefined;
  return {
    code: 'MONITOR_QUOTA_EXCEEDED', scope,
    retryAfterSeconds: retryAfter(next ? next.reserved_at + windowMs - now : windowMs),
  };
}

export function sharedHistoryAdmission(apiKey: string, accountId: string) {
  const sharedCap = parseCap(process.env.MONITOR_SHARED_CREDIT_BUDGET, 1_000_000);
  const accountCap = parseCap(process.env.MONITOR_SHARED_ACCOUNT_DAILY_CREDIT_CAP ?? '3000', 100_000);
  const keyFingerprint = fingerprint(apiKey);
  const accountHash = fingerprint('monitor-history-account:' + accountId);

  async function reserve() {
    // Commit latency consumes the dispatch allowance. The lease and abort
    // bound overlap in normal operation; the provider cannot fence a paused process.
    const deadline = performance.now() + UPSTREAM_LEASE_MS - UPSTREAM_GAP_MS;
    const leaseId = randomUUID();
    let failure: QuotaFailure | undefined;
    try {
      failure = await postgres.transaction(async () => {
        await postgres.prepare("SET LOCAL statement_timeout = '2s'").run();
        const gate = await postgres.prepare(`
          SELECT available_at FROM token_monitor.monitor_history_gate
          WHERE singleton = true FOR UPDATE
        `).get() as { available_at: number } | undefined;
        if (!gate) throw unavailable();
        const { now } = await postgres.prepare(`
          SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint AS now
        `).get() as { now: number };

        const exhausted = await budgetFailure('shared', null, sharedCap, SHARED_WINDOW_MS, now)
          ?? await budgetFailure('account', accountHash, accountCap, ACCOUNT_WINDOW_MS, now);
        if (exhausted) return exhausted;
        if (gate.available_at > now) {
          return { code: 'MONITOR_RATE_LIMITED', retryAfterSeconds: retryAfter(gate.available_at - now) };
        }

        await postgres.prepare(`
          UPDATE token_monitor.monitor_history_gate
          SET lease_id = ?, available_at = floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint + ?
          WHERE singleton = true
        `).run(leaseId, UPSTREAM_LEASE_MS);
        await postgres.prepare(`
          DELETE FROM token_monitor.monitor_history_usage WHERE reserved_at <= ?
        `).run(now - SHARED_WINDOW_MS);
        await postgres.prepare(`
          INSERT INTO token_monitor.monitor_history_usage (id, account_hash, key_fingerprint, credits, reserved_at)
          VALUES (?, ?, ?, ?, ?)
        `).run(leaseId, accountHash, keyFingerprint, HISTORY_CALL_CREDITS, now);
      });
    } catch {
      throw unavailable();
    }
    if (failure) throw new MonitorHistoryQuotaError(failure);

    async function release() {
      try {
        await postgres.transaction(async () => {
          await postgres.prepare("SET LOCAL statement_timeout = '2s'").run();
          await postgres.prepare(`
            UPDATE token_monitor.monitor_history_gate
            SET lease_id = NULL, available_at = floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint + ?
            WHERE singleton = true AND lease_id = ?
          `).run(UPSTREAM_GAP_MS, leaseId);
        });
      } catch {
        // A failed release leaves the original bounded lease in place.
        console.error('Monitor history lease release failed');
      }
    }
    return { deadline, release, expired: unavailable };
  }

  return { coalescingKey: accountHash, reserve };
}

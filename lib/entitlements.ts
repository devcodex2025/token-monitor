import { postgres } from './postgres';
import { plans, type PaidPlan } from './plans';

export async function membership(userId: string) {
  const row = (await postgres
    .prepare(
      `SELECT plan, valid_until AS "until" FROM token_monitor.tmr_orders
    WHERE user_id = ? AND valid_until > ? ORDER BY valid_until DESC LIMIT 1`,
    )
    .get(userId, Date.now())) as { plan: PaidPlan; until: number } | undefined;
  return row ?? { plan: 'free' as const, until: null };
}

export async function limits(userId: string) {
  return plans[(await membership(userId)).plan];
}

export class PlanLimit extends Error {}
export async function stockSlots(owner: string) {
  const plan = owner.startsWith('user:') ? await limits(owner.slice(5)) : plans.free;
  const row = (await postgres
    .prepare('SELECT count(*) AS total FROM token_monitor.stock_watchlists WHERE guest_id = ?')
    .get(owner)) as { total: number };
  return { remaining: Math.max(0, plan.limit - row.total), plan };
}

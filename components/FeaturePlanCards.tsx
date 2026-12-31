'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { plans, prices, type Plan } from '@/lib/plans';
import { featureNames, planIncludesFeature, planOrder, requiredFeaturePlan, type PlanFeature } from '@/lib/featurePlans';

export default function FeaturePlanCards({ feature, count = 0, currentPlan }: {
  feature: PlanFeature;
  count?: number;
  currentPlan?: Plan;
}) {
  const { status, data: session } = useSession();
  const [account, setAccount] = useState<{ userId: string; plan: Plan } | null>(null);
  const capacity = feature === 'tokens' || feature === 'stocks' || feature === 'positions';
  const userId = session?.user?.id;
  useEffect(() => {
    if (!capacity || currentPlan || status !== 'authenticated' || !userId) return;
    const controller = new AbortController();
    setAccount(null);
    fetch('/api/billing', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) return;
        const payload = await response.json();
        if (!controller.signal.aborted && planOrder.includes(payload.account?.plan)) {
          setAccount({ userId, plan: payload.account.plan });
        }
      }).catch(() => {});
    return () => controller.abort();
  }, [capacity, currentPlan, status, userId]);

  const active = currentPlan ?? (status === 'unauthenticated' ? 'free' : account?.userId === userId ? account?.plan : undefined);
  const required = requiredFeaturePlan(feature, count);
  if (status === 'loading' || (capacity && (!active || count < plans[active].limit))) return null;
  if (!capacity && active && planIncludesFeature(active, feature)) return null;
  if (!required) return <p className="text-sm text-terminal-secondary">Premium allows {plans.premium.limit} assets. Remove an asset or close a position before adding another.</p>;

  return (
    <section aria-label={`Plans for ${featureNames[feature]}`} className="min-w-0 space-y-3 rounded-xl border border-terminal-outline bg-terminal-panel p-4">
      <div>
        <p className="font-semibold text-white">{featureNames[feature]}</p>
        <p className="mt-1 text-sm text-terminal-secondary">{plans[required].name} is the minimum plan required to unlock this feature.</p>
        {feature === 'shared-monitor' && <p className="mt-1 text-xs text-terminal-muted">Your own Helius key works on every plan.</p>}
      </div>
      <div className="grid min-w-0 gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 12rem), 1fr))' }}>
        {planOrder.map(plan => {
          const included = planIncludesFeature(plan, feature, count);
          const current = active === plan;
          return (
            <article key={plan} aria-label={`${plans[plan].name} plan`} className={`min-w-0 space-y-2 rounded-lg border p-3 ${plan === required ? 'border-terminal-link bg-terminal-tint' : 'border-terminal-border bg-terminal-bg/50'}`}>
              <h3 className="font-semibold text-white">{plans[plan].name}</h3>
              <p className="text-xs font-semibold text-terminal-link">{plan === required ? 'Minimum required plan' : included ? 'Feature included' : 'Feature not included'}{current && ' · Current plan'}</p>
              <p className="text-sm text-terminal-secondary">{prices[plan]} USDC{plan !== 'free' && ' / 30 days'}</p>
              {capacity && <p className="text-xs text-terminal-secondary">Up to {plans[plan].limit} {feature === 'positions' ? 'open positions per portfolio' : feature === 'stocks' ? 'watched stocks' : 'watched tokens'}</p>}
              {included && !current && <a href={`/pricing#plan-${plan}`} className="inline-flex rounded-md bg-terminal-tint px-3 py-2 text-sm font-semibold text-terminal-link underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-terminal-link">View {plans[plan].name} plan</a>}
            </article>
          );
        })}
      </div>
      <p className="text-xs text-terminal-muted">Prices in USDC. Payment in $TMR. Annual plans are available at checkout.{status === 'unauthenticated' && ' Sign in to activate a paid plan.'}</p>
    </section>
  );
}

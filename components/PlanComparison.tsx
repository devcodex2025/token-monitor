import type { ReactNode } from 'react';
import { plans, planPrice, type BillingPeriod, type PaidPlan, type Plan } from '@/lib/plans';
import { MAX_PRICE_ALERT_RULES } from '@/lib/priceAlertLimits';
import { MAX_IMPORT_ROWS } from '@/lib/portfolioImportFormat';

export const planIds = ['free', 'standard', 'premium'] as const;
type Row = { label: string; value?: (plan: Plan) => string | number; note?: ReactNode };
const limit = (plan: Plan) => plans[plan].limit;
const groups: { title: string; rows: Row[] }[] = [
  {
    title: 'Watchlists',
    rows: [
      { label: 'Watched tokens', value: limit },
      { label: 'Watched tokenized stocks', value: limit, note: 'Token and stock watchlists have separate limits.' },
    ],
  },
  {
    title: 'Demo trading',
    rows: [
      { label: 'Open positions per demo portfolio', value: limit, note: 'Each portfolio has its own position limit.' },
      {
        label: 'Batch JSON import into demo portfolios',
        value: (plan) => plan === 'premium' ? `Up to ${MAX_IMPORT_ROWS} assets per import` : 'Not included',
        note: <>Percentage-weighted import requires Premium. <a href="/examples/demo-crypto-example.json">View example JSON</a>.</>,
      },
      { label: 'Crypto and tokenized stock demo portfolios', note: 'Sign in to trade with virtual funds.' },
      { label: 'Simulated market and pending orders' },
      { label: 'Demo portfolio history, analytics and CSV export' },
    ],
  },
  {
    title: 'Research and monitoring',
    rows: [
      { label: 'Token Discovery and Early Radar' },
      { label: 'Token analytics and comparisons' },
      { label: 'Live Monitor', value: (plan) => plan === 'free' ? 'Own Helius key' : 'Shared or own Helius key', note: 'Your own Helius API key is accepted on every plan; provider access and limits apply. The shared key requires active Standard or Premium access.' },
      { label: 'Wallet Radar' },
      {
        label: 'Smart Money directory and wallet follows',
        note: 'Browse the public directory as a guest. Sign in to save wallet follows.',
      },
      { label: 'Tokenized stock research' },
      { label: 'Solana Portfolio Tracker' },
      {
        label: 'In-app price alerts',
        value: () => `Up to ${MAX_PRICE_ALERT_RULES} saved rules`,
        note: 'Set price-above and price-below thresholds. Events appear in the app as price checks run.',
      },
      { label: 'Public signal reports and CSV export' },
    ],
  },
];

function PlanCell({ plan, children }: { plan: Plan; children: ReactNode }) {
  return (
    <td>
      <span className="tm-cell-plan" aria-hidden="true">{plans[plan].name}</span>
      <span className="tm-cell-value">{children}</span>
    </td>
  );
}

export default function PlanComparison({ period, savings, premiumDue }: {
  period: BillingPeriod;
  savings: Record<PaidPlan, string>;
  premiumDue: string;
}) {
  const annual = period === 'annual';
  return (
    <section id="compare-plans" className="tm-comparison" aria-labelledby="comparison-heading" tabIndex={-1}>
      <h2 id="comparison-heading">Compare plans</h2>
      <p>Sign up for a free account to save wallet follows and use demo trading. Market and wallet data coverage varies by provider and asset.</p>
      <p className="tm-scroll-hint">Scroll the table to see all three plans.</p>
      <div className="tm-table-scroll" role="region" aria-label="Plan comparison table" tabIndex={0}>
        <table>
          <caption className="sr-only">Token Monitor prices and features by plan</caption>
          <thead>
            <tr>
              <th scope="col">Feature</th>
              {planIds.map((plan) => <th scope="col" key={plan}>{plans[plan].name}</th>)}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Price <small>{annual ? '365 days, paid upfront' : '30 days'}</small>
                {Number(premiumDue) < planPrice('premium', period) && <small>Premium includes your Standard credit.</small>}
              </th>
              {planIds.map((plan) => <PlanCell plan={plan} key={plan}>{plan === 'premium' ? premiumDue : planPrice(plan, period)} USDC</PlanCell>)}
            </tr>
            {annual && (
              <tr>
                <th scope="row">Annual savings <small>Compared with 12 × 30 days (360 days)</small></th>
                {planIds.map((plan) => (
                  <PlanCell plan={plan} key={plan}>{plan === 'free' ? <span aria-label="No savings">—</span> : savings[plan]}</PlanCell>
                ))}
              </tr>
            )}
          </tbody>
          {groups.map(({ title, rows }) => (
            <tbody key={title}>
              <tr className="tm-table-group"><th scope="rowgroup" colSpan={4}>{title}</th></tr>
              {rows.map(({ label, value, note }) => (
                <tr key={label}>
                  <th scope="row">{label}{note && <small>{note}</small>}</th>
                  {planIds.map((plan) => <PlanCell plan={plan} key={plan}>{value ? value(plan) : 'Included'}</PlanCell>)}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}

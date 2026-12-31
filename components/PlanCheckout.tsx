'use client';
import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useWallet, useConnection } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { clusterApiUrl, Transaction } from '@solana/web3.js';
import { ArrowRight, Check, Gem, Layers, Zap } from 'lucide-react';
import { MAX_IMPORT_ROWS } from '@/lib/portfolioImportFormat';
import { MAX_PRICE_ALERT_RULES } from '@/lib/priceAlertLimits';
import {
  plans,
  planPrice,
  annualSavings,
  annualMonthlyEquivalent,
  billingDays,
  planExpiry,
  type BillingPeriod,
  formatTmr,
  type PaidPlan,
  type Plan,
  bags,
  swapUrl,
  USDC,
} from '@/lib/plans';
import SignInModal from './SignInModal';
import PlanComparison, { planIds } from './PlanComparison';

const standardSavings = annualSavings('standard');
const premiumSavings = annualSavings('premium');
const savings = {
  standard: `Save ${standardSavings.amount} USDC (${standardSavings.percent}%)`,
  premium: `Save ${premiumSavings.amount} USDC (${premiumSavings.percent}%)`,
};
const icons = { free: Layers, standard: Zap, premium: Gem };
const date = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const usdc = (cents: number) => (cents / 100).toFixed(cents % 100 ? 2 : 0);

type Receipt = { reference: string; signature: string };
type Offer = {
  plan: PaidPlan;
  period: BillingPeriod;
  wallet: string;
  reference: string;
  transaction: string;
  simulated?: boolean;
  recipient?: string;
  units: string;
  balance: string;
  creditCents: number;
  insufficient?: boolean;
  expires: number;
};
type Account = {
  plan: Plan;
  until: number | null;
  source: 'free' | 'payment' | 'grant';
  standardUntil?: number;
  premiumCreditCents?: Record<BillingPeriod, number>;
};
async function api(body?: object) {
  const r = await fetch(
    '/api/billing',
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { cache: 'no-store' },
  );
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}
export default function PlanCheckout() {
  const { data: session, status } = useSession();
  const { publicKey, sendTransaction } = useWallet();
  const { connection } = useConnection();
  const { setVisible } = useWalletModal();
  const [period, setPeriod] = useState<BillingPeriod>('monthly');
  const yearly = period === 'annual';
  const [auth, setAuth] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [recipient, setRecipient] = useState('');
  const [selected, setSelected] = useState<PaidPlan | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [pending, setPending] = useState<Receipt | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const wallet = publicKey?.toBase58();
  const key = 'tmr-order-' + session?.user?.id;
  useEffect(() => setSelected(null), [key, status]);
  useEffect(() => {
    if (selected) document.getElementById('plan-review')?.scrollIntoView({ block: 'nearest' });
  }, [selected, offer, message]);
  useEffect(() => {
    let live = true;
    setOffer(null);
    setPending(null);
    setAccount(null);
    setRecipient('');
    setMessage('');
    if (status === 'authenticated') {
      try {
        setPending(JSON.parse(localStorage.getItem(key) || 'null'));
      } catch {}
      api()
        .then((d) => {
          if (live) {
            setAccount(d.account);
            setRecipient(d.recipient);
            if (!d.account) setMessage('Sign in again to load your plan.');
          }
        })
        .catch(() => {
          if (live) setMessage('Could not load plan. Reload to retry.');
        });
    }
    return () => {
      live = false;
    };
  }, [key, status, wallet]);
  useEffect(() => {
    if (!offer?.expires) return;
    const timer = setTimeout(
      () => {
        setOffer(null);
        setMessage('Quote expired. Request a fresh quote.');
      },
      Math.max(0, offer.expires - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [offer]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Unable to complete checkout.');
    } finally {
      setBusy(false);
    }
  }
  async function verify(receipt: Receipt) {
    const data = await api({ action: 'verify', ...receipt });
    if (data.account?.failed) {
      try {
        localStorage.removeItem(key);
      } catch {}
      setPending(null);
      setMessage('The transfer failed on Solana. Request a new quote.');
      return;
    }
    if (!data.account) {
      setMessage('Awaiting finalization. Check again shortly without paying twice.');
      return;
    }
    setAccount(data.account);
    setSelected(null);
    setPending(null);
    setMessage('Payment verified. Your plan is active and your portfolio is unchanged.');
    try {
      localStorage.removeItem(key);
    } catch {}
  }
  async function pay() {
    if (!offer || offer.period !== period || offer.wallet !== wallet || offer.expires <= Date.now() || pending)
      throw new Error('Request a new quote.');
    if (!offer.simulated || offer.recipient !== recipient) throw new Error('Request a new quote.');
    // The server verified mainnet and simulated this transaction. The public
    // RPC rejects browser requests, so only probe custom wallet endpoints.
    if (connection.rpcEndpoint.replace(/\/$/, '') !== clusterApiUrl('mainnet-beta').replace(/\/$/, '') &&
        (await connection.getGenesisHash()) !== '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')
      throw new Error('Select Solana mainnet.');
    if (offer.expires <= Date.now()) throw new Error('Quote expired. Request a new quote.');
    const tx = Transaction.from(Uint8Array.from(atob(offer.transaction), c => c.charCodeAt(0)));
    if (tx.feePayer?.toBase58() !== wallet) throw new Error('Wallet changed. Request a new quote.');
    setOffer(null);
    const signature = await sendTransaction(tx, connection);
    const receipt = { reference: offer.reference, signature };
    setPending(receipt);
    try {
      localStorage.setItem(key, JSON.stringify(receipt));
    } catch {}
    await verify(receipt);
  }
  function prepare(plan: PaidPlan) {
    if (!wallet) {
      setVisible(true);
      return;
    }
    setOffer(null);
    void run(async () => {
      const result = await api({ action: 'prepare', plan, wallet, period, price: planPrice(plan, period) });
      if (!result.insufficient && (result.simulated !== true || result.recipient !== recipient))
        throw new Error('Checkout changed. Reload before paying.');
      setOffer({ ...result, wallet, plan, period });
    });
  }
  const activeOffer = offer?.period === period && offer.wallet === wallet ? offer : null;
  const premiumCredit = activeOffer?.plan === 'premium'
    ? activeOffer.creditCents
    : account?.premiumCreditCents?.[period] ?? 0;
  const premiumDue = usdc(planPrice('premium', period) * 100 - premiumCredit);
  return (
    <>
      {account && (
        <div className="tm-plan-account">
          <strong>{plans[account.plan].name} plan</strong>
          {account.until && <span>Active through {date(account.until)}</span>}
          {account.source === 'grant' && <span>Premium access was granted by an administrator.</span>}
          {account.plan === 'standard' && <span>Unused Standard time counts toward Premium.</span>}
          {account.plan === 'premium' && account.standardUntil && <span>Then Standard through {date(account.standardUntil)}</span>}
        </div>
      )}
      <div className="tm-plan-toolbar">
        <div className="tm-billing" role="group" aria-label="Billing period" aria-describedby="billing-basis">
          {(['monthly', 'annual'] as const).map((option) => (
            <button
              key={option}
              type="button"
              disabled={busy || !!pending}
              aria-pressed={period === option}
              onClick={() => {
                if (period !== option) {
                  setOffer(null);
                  setSelected(null);
                  setMessage('');
                  setPeriod(option);
                }
              }}
            >
              {option === 'monthly' ? '30 days' : 'Annual'}
              {option === 'annual' && <span>Save {standardSavings.percent}%</span>}
            </button>
          ))}
        </div>
        <a href="#compare-plans">Compare plans ↓</a>
      </div>
      <p id="billing-basis">Prices in USDC · Pay only in $TMR · No automatic renewal · Network and swap fees are separate.
        {yearly && ' Annual savings compare 365 days with 12 × 30 days (360 days).'}
      </p>
      <div className="tm-plans">
        {planIds.map((id) => {
          const plan = plans[id];
          const Icon = icons[id];
          const current = account?.plan === id;
          const grant = account?.source === 'grant';
          const downgrade = account?.plan === 'premium' && id === 'standard';
          const reviewing = selected === id && !pending && !grant && !downgrade;
          const quote = activeOffer?.plan === id ? activeOffer : null;
          const credit = id === 'premium' ? premiumCredit : 0;
          const price = planPrice(id, period);
          const due = id === 'premium' ? premiumDue : String(price);
          const recommended = id === 'standard' && (!account || account.plan === 'free');
          const label = current ? 'Renew ' + plan.name : 'Upgrade to ' + plan.name;
          return (
            <article key={id} aria-label={plan.name} className="tm-card tm-plan"
              data-featured={recommended || (id === 'premium' && account?.plan === 'standard')}
              data-current={current}>
              <div className="tm-plan-heading">
                <h2><Icon size={21} aria-hidden="true" />{plan.name}</h2>
                {current ? <span>Current plan</span> : recommended && <span>Recommended</span>}
              </div>
              <p>{plan.description}</p>
              <div className="tm-plan-cost">
                <div className="tm-price">{due} <small>USDC</small></div>
                <small>{id === 'free' ? 'No payment required' : yearly ? '365 days, paid upfront' : 'For 30 days'}</small>
                {credit > 0 && <div className="tm-saving"><s>{price} USDC</s> · Standard credit −{usdc(credit)} USDC</div>}
                {yearly && id !== 'free' && (
                  <div className="tm-card-savings">
                    <small>{credit ? (Number(due) / 12).toFixed(2) : annualMonthlyEquivalent(id)} USDC / month equivalent</small>
                    <small>12 × 30 days · {annualSavings(id).base} USDC</small>
                    <small className="tm-saving">Annual savings · {savings[id]}</small>
                  </div>
                )}
              </div>
              <div className="tm-plan-details">
                <dl>
                  {['Watched tokens', 'Watched tokenized stocks', 'Positions per demo portfolio'].map((item) => (
                    <div key={item}><dt>{item}</dt><dd>{plan.limit}</dd></div>
                  ))}
                </dl>
                <ul>
                  {[
                    id === 'free' ? 'Live Monitor with your Helius key' : 'Shared or personal Helius key',
                    `${MAX_PRICE_ALERT_RULES} in-app price alerts`,
                    id === 'premium' ? `JSON import · up to ${MAX_IMPORT_ROWS} assets` : 'Trade history and CSV export',
                  ].map(item => <li key={item}><Check aria-hidden="true" size={16} />{item}</li>)}
                </ul>
              </div>
              <div className="tm-plan-actions">
                {id === 'free' ? (
                  <a className="tm-action" href="/watchlist">Open watchlist <ArrowRight size={16} aria-hidden="true" /></a>
                ) : grant || downgrade ? (
                  <a className="tm-action" href="/account">{current ? 'View account' : 'Included in Premium'}</a>
                ) : (
                  <button className="tm-action" type="button" disabled={busy || !!pending || status === 'loading' || (!!session && !account)}
                    aria-expanded={reviewing}
                    onClick={() => {
                      if (!session) return setAuth(true);
                      setSelected(reviewing ? null : id);
                      setOffer(null);
                      setMessage('');
                    }}>
                    {!session ? 'Sign in to upgrade' : reviewing ? 'Close summary' : label}
                  </button>
                )}
                {reviewing && (
                  <section id="plan-review" className="tm-order-summary" aria-label="Order summary">
                    <h3>{plan.name} · {billingDays[period]} days</h3>
                    <p>{current && account.until
                      ? 'New expiry ' + date(planExpiry(account.until, period))
                      : 'Starts after payment verification.'}</p>
                    {yearly && <p className="tm-saving">Annual savings · {savings[id]}</p>}
                    {credit > 0 && <p>Standard credit −{usdc(credit)} USDC for overlapping time. The discount is recalculated when you request a quote.</p>}
                    <p><strong>{due} USDC{quote && ' · ' + formatTmr(quote.units)}</strong></p>
                    {quote && <p>Balance {formatTmr(quote.balance)} · Solana mainnet</p>}
                    {quote?.insufficient && (
                      <p>Insufficient $TMR. <a href="#get-tmr">Swap for $TMR</a> and request a new quote.</p>
                    )}
                    {!recipient ? <p>Checkout is unavailable.</p> : !quote || quote.insufficient ? (
                      <button className="tm-action" disabled={busy} onClick={() => prepare(id)}>
                        {quote ? 'Refresh quote' : wallet ? 'Get $TMR quote' : 'Connect wallet'}
                      </button>
                    ) : (
                      <>
                        <p>Simulation passed on Solana mainnet.</p>
                        <p>Recipient <code>{recipient}</code></p>
                        <p>
                          Review the transfer in your wallet before {new Date(quote.expires).toLocaleTimeString()}.
                          Network and token account fees may require SOL.
                        </p>
                        <button className="tm-action" disabled={busy} onClick={() => void run(pay)}>
                          Pay {formatTmr(quote.units)}
                        </button>
                      </>
                    )}
                    <p role="status">{busy ? 'Checking Solana…' : message}</p>
                  </section>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {pending && (
        <section className="tm-card">
          <a
            href={'https://solscan.io/tx/' + pending.signature}
            target="_blank"
            rel="noopener noreferrer"
          >
            View submitted payment ↗
          </a>{' '}
          <button className="tm-action" disabled={busy} onClick={() => void run(() => verify(pending))}>
            Check payment
          </button>
        </section>
      )}
      {(!selected || pending) && <p role="status">{busy ? 'Checking Solana…' : message}</p>}
      <PlanComparison period={period} savings={savings} premiumDue={premiumDue} />
      <div className="tm-card" id="get-tmr">
        <h2>Need $TMR?</h2>
        <p>
          Swap in your wallet, then return for a fresh quote. A swap alone does not activate a plan. If
          no route is available, checkout pauses.
        </p>
        <div className="tm-links">
          <a href={bags} target="_blank" rel="noreferrer">
            Open Bags ↗
          </a>
          <a href={swapUrl(USDC)} target="_blank" rel="noreferrer">
            Swap USDC for $TMR on Jupiter ↗
          </a>
          <a href="/tmr">Verify the mint →</a>
        </div>
      </div>
      <SignInModal open={auth} onClose={() => setAuth(false)} />
    </>
  );
}

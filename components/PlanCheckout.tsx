'use client';
import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useWallet, useConnection } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { Transaction } from '@solana/web3.js';
import {
  plans,
  planPrice,
  annualSavings,
  annualMonthlyEquivalent,
  billingDays,
  type BillingPeriod,
  formatTmr,
  type PaidPlan,
  type Plan,
  bags,
  swapUrl,
  USDC,
} from '@/lib/plans';
import SignInModal from './SignInModal';
import { trackProductIntent, trackVerifiedCheckout } from '@/lib/productAnalytics';
import PlanComparison, { planIds } from './PlanComparison';

const standardSavings = annualSavings('standard');
const premiumSavings = annualSavings('premium');
const savings = {
  standard: `Save ${standardSavings.amount} USDC (${standardSavings.percent}%)`,
  premium: `Save ${premiumSavings.amount} USDC (${premiumSavings.percent}%)`,
};

type Receipt = { reference: string; signature: string };
type Offer = {
  plan: PaidPlan;
  period: BillingPeriod;
  wallet: string;
  reference: string;
  transaction: string;
  units: string;
  balance: string;
  insufficient?: boolean;
  expires: number;
};
type Account = { plan: Plan; until: number | null; source?: 'free' | 'payment' | 'grant' };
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
  const [offer, setOffer] = useState<Offer | null>(null);
  const [pending, setPending] = useState<Receipt | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const wallet = publicKey?.toBase58();
  const key = 'tmr-order-' + session?.user?.id;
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
            if (!d.enabled) setMessage('Checkout is unavailable.');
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
    setPending(null);
    setMessage('Payment verified. Your plan is active.');
    trackVerifiedCheckout(receipt.reference);
    try {
      localStorage.removeItem(key);
    } catch {}
  }
  async function pay() {
    if (!offer || offer.period !== period || offer.wallet !== wallet || offer.expires <= Date.now() || pending)
      throw new Error('Request a new quote.');
    if ((await connection.getGenesisHash()) !== '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')
      throw new Error('Select Solana mainnet.');
    if (offer.expires <= Date.now()) throw new Error('Quote expired. Request a new quote.');
    const tx = Transaction.from(Buffer.from(offer.transaction, 'base64'));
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
    if (!session) {
      setAuth(true);
      return;
    }
    if (!wallet) {
      setVisible(true);
      return;
    }
    setOffer(null);
    void run(async () => {
      setOffer({
        ...(await api({ action: 'prepare', plan, wallet, period, price: planPrice(plan, period) })),
        wallet,
        plan,
        period,
      });
      trackProductIntent({ name: 'checkout_quote_ready', plan, period });
    });
  }
  return (
    <>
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
      <p id="billing-basis">Annual savings compare 365 days, paid upfront, with 12 × 30 days (360 days).</p>
      <div className="tm-plans">
        {planIds.map((id) => {
          const plan = plans[id];
          return (
            <article key={id} aria-label={plan.name} className={id === 'standard' ? 'tm-card tm-highlight' : 'tm-card'}>
              <h2>
                {plan.name}{' '}
                {id === 'standard' && <span className="tm-recommended">Recommended</span>}
              </h2>
              <p>{plan.description}</p>
              <div className="tm-price">
                {planPrice(id, period)} <small>USDC</small>
              </div>
              <small>
                {id === 'free'
                  ? 'No payment required'
                  : yearly
                    ? '365 days, paid upfront'
                    : '30 days · payable only in $TMR'}
              </small>
              {yearly && id !== 'free' && (
                <div className="tm-card-savings">
                  <small>{annualMonthlyEquivalent(id)} USDC / month equivalent</small>
                  <small>12 × 30 days · {annualSavings(id).base} USDC</small>
                  <small className="tm-saving">Annual savings · {savings[id]}</small>
                </div>
              )}
              <ul>
                <li>{plan.limit} watched tokens</li>
                <li>{plan.limit} watched tokenized stocks</li>
                <li>{plan.limit} open positions per demo portfolio</li>
                {'features' in plan && plan.features.map((feature) => <li key={feature}>{feature}</li>)}
              </ul>
              {id === 'free' ? (
                <a href="/watchlist">Open watchlist →</a>
              ) : (
                <button
                  className="tm-action"
                  disabled={
                    busy ||
                    !!pending ||
                    (account !== null && account.plan !== 'free') ||
                    status === 'loading' ||
                    (!!session && !recipient)
                  }
                  onClick={() => prepare(id)}
                >
                  {account?.plan === id
                    ? 'Current plan'
                    : account?.source === 'grant'
                      ? 'Premium already active'
                    : account?.until
                      ? 'Available after expiry'
                      : !session
                        ? 'Sign in to upgrade'
                        : !wallet
                          ? 'Connect wallet'
                          : 'Get $TMR quote'}
                </button>
              )}
              {offer?.plan === id && offer.period === period && offer.wallet === wallet && (
                <section className="tm-order-summary" aria-label="Order summary">
                  <h3>{plan.name} · {billingDays[offer.period]} days</h3>
                  {offer.period === 'annual' && <p className="tm-saving">Annual savings · {savings[id]}</p>}
                  <p><strong>{planPrice(id, offer.period)} USDC · {formatTmr(offer.units)}</strong></p>
                  <p>Balance {formatTmr(offer.balance)} · Solana mainnet</p>
                  {offer.insufficient ? (
                    <p>Insufficient $TMR. <a href="#get-tmr">Swap for $TMR</a> and request a new quote.</p>
                  ) : (
                    <>
                      <p>Recipient <code>{recipient}</code></p>
                      <p>
                        Review the transfer in your wallet before {new Date(offer.expires).toLocaleTimeString()}.
                        Network and token account fees may require SOL.
                      </p>
                      <button className="tm-action" disabled={busy} onClick={() => void run(pay)}>
                        Pay {formatTmr(offer.units)}
                      </button>
                    </>
                  )}
                </section>
              )}
            </article>
          );
        })}
      </div>
      {account?.until && <p>Active through {new Date(account.until).toLocaleDateString('en-GB')}.</p>}
      {account?.source === 'grant' && <p>Premium access was granted by an administrator.</p>}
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
      <p role="status">{busy ? 'Checking Solana…' : message}</p>
      <PlanComparison period={period} savings={savings} />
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

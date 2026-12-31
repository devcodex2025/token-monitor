'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { Connection } from '@solana/web3.js';
import bs58 from 'bs58';
import { AlertTriangle, ArrowDownUp, ExternalLink, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';
import {
  checkSwapAvailability,
  confirmPortfolioPurchase,
  PortfolioReviewError,
  prepareAssetSwap,
  type SwapInputAsset,
  USDC_MINT,
  WSOL_MINT,
} from '@/lib/portfolioSwap';
import { APPROVED_SWAP_FEE_BPS, calculateSwapFeeUnits } from '@/lib/jupiterFeePolicy';
import { JupiterBuildQuoteError } from '@/lib/jupiterBuildQuote';
import styles from './AssetSwapCard.module.css';

type SwapOrder = Awaited<ReturnType<typeof prepareAssetSwap>>;
type Availability = Awaited<ReturnType<typeof checkSwapAvailability>>;

const PRESETS: Record<SwapInputAsset, string[]> = {
  USDC: ['10', '25', '50', '100'],
  SOL: ['0.05', '0.1', '0.25', '0.5'],
};
const SLIPPAGE_OPTIONS = [
  { bps: 50, label: '0.5%' },
  { bps: 100, label: '1%' },
  { bps: 200, label: '2%' },
];
const unavailableMessages: Record<Exclude<Availability, 'ready' | 'fee-account-missing'>, string> = {
  'wrong-network': 'Swaps paused. Checkout requires Solana mainnet.',
  'rpc-unavailable': 'Solana RPC is temporarily unavailable. Retry the check.',
  'fee-account-invalid': 'Swaps paused. The platform fee account failed verification.',
};

function formatUnits(value: bigint, decimals: number, maxFraction = decimals): string {
  const scale = 10n ** BigInt(decimals);
  const whole = value / scale;
  if (maxFraction === 0 || decimals === 0) return whole.toLocaleString('en-US');
  const fraction = String(value % scale)
    .padStart(decimals, '0')
    .slice(0, maxFraction)
    .replace(/0+$/, '');
  return fraction ? `${whole.toLocaleString('en-US')}.${fraction}` : whole.toLocaleString('en-US');
}

function parseDecimalUnits(input: string, decimals: number): bigint | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null;
  const [whole, frac = ''] = trimmed.split('.');
  if (frac.length > decimals) return null;
  const raw = BigInt(whole) * (10n ** BigInt(decimals)) + BigInt((frac + '0'.repeat(decimals)).slice(0, decimals));
  return raw > 0n ? raw : null;
}

export default function AssetSwapCard({
  mint,
  symbol,
  name,
  assetType = 'token',
}: {
  mint: string;
  symbol: string;
  name?: string;
  assetType?: 'token' | 'stock';
}) {
  const isUsdc = mint === USDC_MINT.toBase58();
  const isWsol = mint === WSOL_MINT.toBase58();
  const defaultAsset: SwapInputAsset = isUsdc ? 'SOL' : 'USDC';

  const connection = useMemo(
    () =>
      typeof window === 'undefined'
        ? undefined
        : new Connection(new URL('/api/portfolio-checkout/rpc', window.location.origin).href, {
            commitment: 'confirmed',
            disableRetryOnRateLimit: true,
          }),
    [],
  );

  const { publicKey, signTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const wallet = publicKey?.toBase58();
  const lockKey = wallet ? `tm:portfolio-order:${wallet}` : '';

  const [inputAsset, setInputAsset] = useState<SwapInputAsset>(defaultAsset);
  const [amountText, setAmountText] = useState('');
  const [slippageBps, setSlippageBps] = useState(50);
  const [availability, setAvailability] = useState<Availability>();
  const [availabilityAttempt, setAvailabilityAttempt] = useState(0);
  const [order, setOrder] = useState<SwapOrder>();
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const active = useRef(true);

  const decimals = inputAsset === 'SOL' ? 9 : 6;
  const available = availability === 'ready' || availability === 'fee-account-missing';
  const rawAmount = parseDecimalUnits(amountText, decimals);
  let feeUnits: bigint | null = null;
  let amountError = '';
  if (amountText.trim()) {
    if (!rawAmount) {
      amountError = `Enter a positive ${inputAsset} amount (up to ${decimals} decimals).`;
    } else {
      try {
        feeUnits = calculateSwapFeeUnits(rawAmount);
      } catch {
        amountError = `Amount is too small to include the ${(APPROVED_SWAP_FEE_BPS / 100).toFixed(1)}% platform fee.`;
      }
    }
  }

  useEffect(() => {
    active.current = true;
    setInputAsset(isUsdc ? 'SOL' : 'USDC');
    setOrder(undefined);
    setError('');
    setStatus('');
    return () => {
      active.current = false;
    };
  }, [isUsdc, mint]);

  useEffect(() => {
    setOrder(undefined);
    setError('');
    setStatus('');
    setReceipt('');
    setConfirmed(false);
    if (lockKey) {
      try {
        setReceipt(localStorage.getItem(lockKey) || '');
      } catch {
        setError('Allow browser storage to protect pending orders.');
      }
    }
  }, [lockKey]);

  useEffect(() => {
    if (!connection) return;
    let cancelled = false;
    setAvailability(undefined);
    void checkSwapAvailability(connection, inputAsset).then((result) => {
      if (!cancelled) setAvailability(result);
    });
    return () => {
      cancelled = true;
    };
  }, [connection, inputAsset, availabilityAttempt]);

  useEffect(() => {
    if (!order) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((order.expires - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) {
        setOrder(undefined);
        setStatus('Quote expired. Review fresh prices before signing.');
      }
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [order]);

  function switchInputAsset(next: SwapInputAsset) {
    if (next === inputAsset) return;
    if ((next === 'USDC' && isUsdc) || (next === 'SOL' && isWsol)) return;
    setInputAsset(next);
    setAmountText('');
    setOrder(undefined);
    setError('');
    setStatus('');
  }

  async function reviewSwap() {
    if (!connection || !publicKey || !rawAmount || feeUnits === null || busy || !available || receipt) return;
    setBusy(true);
    setError('');
    setStatus('Fetching Jupiter Swap v2 route and simulating the transaction…');
    try {
      const quote = await prepareAssetSwap(connection, publicKey, {
        inputAsset,
        outputMint: mint,
        amount: rawAmount,
        slippageBps,
      });
      if (!active.current) return;
      setOrder(quote);
      setStatus('');
    } catch (cause) {
      if (!active.current) return;
      if (cause instanceof PortfolioReviewError) {
        setError(cause.message);
      } else if (cause instanceof JupiterBuildQuoteError) {
        const seconds = Math.max(1, Math.ceil(((cause.retryAt ?? Date.now()) - Date.now()) / 1000));
        setError(
          cause.kind === 'rate_limited'
            ? `Jupiter quote limit reached. Retry in ${seconds}s. No swap was sent.`
            : cause.kind === 'expired'
              ? 'Quote expired. Review fresh prices before signing.'
              : cause.kind === 'no_route'
                ? `Jupiter has no routable swap for this ${inputAsset} amount.`
                : cause.kind === 'invalid_response'
                  ? 'Swap quote could not be verified. Try again later.'
                  : 'Jupiter quotes are temporarily unavailable. Try again later.',
        );
      } else {
        setError('Could not verify the swap simulation. Retry the review. No transaction was sent.');
      }
      setStatus('');
    } finally {
      if (active.current) setBusy(false);
    }
  }

  async function executeSwap() {
    if (!connection || !order || !signTransaction || !lockKey || order.wallet !== wallet || busy || !available || receipt) {
      return;
    }
    setBusy(true);
    setError('');
    const currentOrder = order;
    setOrder(undefined);
    let sent = false;
    try {
      await navigator.locks.request(lockKey, { ifAvailable: true }, async (lock) => {
        if (!lock || localStorage.getItem(lockKey)) {
          setError('Check your pending order for this wallet before starting another swap.');
          return;
        }
        if (Date.now() >= currentOrder.expires) {
          setError('Quote expired before signing. Review fresh prices.');
          return;
        }
        setStatus('Review and approve the transaction in your wallet…');
        const original = currentOrder.transaction.message.serialize();
        const signed = await signTransaction(currentOrder.transaction);
        const bytes = signed.message.serialize();
        if (
          !active.current ||
          Date.now() >= currentOrder.expires ||
          original.length !== bytes.length ||
          !original.every((value, i) => bytes[i] === value) ||
          !signed.signatures[0]?.some(Boolean)
        ) {
          throw new Error('Signature check failed.');
        }
        const signature = bs58.encode(signed.signatures[0]);
        localStorage.setItem(lockKey, signature);
        setReceipt(signature);
        setStatus('Transaction submitted. Waiting for Solana confirmation…');
        sent = true;
        const broadcast = await connection.sendRawTransaction(signed.serialize(), {
          skipPreflight: false,
          maxRetries: 2,
          preflightCommitment: 'confirmed',
        });
        if (broadcast !== signature) throw new Error('Signature mismatch.');
        const confirmation = await confirmPortfolioPurchase(
          connection,
          broadcast,
          currentOrder.lifetime.lastValidBlockHeight,
        );
        if (!active.current) return;
        if (!confirmation.err) {
          setConfirmed(true);
          setAvailability('ready');
          setStatus(`Swap confirmed. ${symbol} was sent to your wallet.`);
        } else {
          setError('Transaction failed on-chain. Network fees may apply.');
          setStatus('');
        }
      });
    } catch {
      if (!active.current) return;
      if (sent) {
        setStatus('Confirmation unavailable. Check the transaction on Solscan before swapping again.');
      } else {
        setError('Swap cancelled or expired before submission. No order was sent.');
        setStatus('');
      }
    } finally {
      if (active.current) setBusy(false);
    }
  }

  const frozen = busy || !!receipt;
  const priceImpactPct = order ? Math.abs(Number(order.priceImpactRatio) * 100) : null;
  const jupUrl = `https://jup.ag/swap/${inputAsset === 'SOL' ? 'SOL' : 'USDC'}-${encodeURIComponent(mint)}`;

  return (
    <section id="buy-swap" className={styles.card} aria-labelledby={`swap-title-${mint.slice(0, 8)}`}>
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>{assetType === 'stock' ? 'Buy tokenized stock' : 'Instant swap'}</p>
          <h2 id={`swap-title-${mint.slice(0, 8)}`} className={styles.title}>
            Buy {symbol}
            {name ? ` · ${name}` : ''}
          </h2>
        </div>
        <span className={styles.badge}>
          <ShieldCheck size={13} aria-hidden="true" />
          0.5% fee
        </span>
      </div>

      <div className={styles.toggle} role="group" aria-label="Payment token">
        {(['USDC', 'SOL'] as SwapInputAsset[]).map((asset) => {
          const disabled = frozen || (asset === 'USDC' && isUsdc) || (asset === 'SOL' && isWsol);
          return (
            <button
              key={asset}
              type="button"
              aria-pressed={inputAsset === asset}
              disabled={disabled}
              onClick={() => switchInputAsset(asset)}
            >
              Pay with {asset}
            </button>
          );
        })}
      </div>

      <label className={styles.field}>
        <span className={styles.fieldTop}>
          <span>You pay</span>
          <span>Mainnet · Jupiter v2</span>
        </span>
        <span className={styles.inputRow}>
          <input
            className={styles.amountInput}
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            value={amountText}
            disabled={frozen}
            aria-label={`${inputAsset} amount to swap for ${symbol}`}
            onChange={(event) => {
              setAmountText(event.target.value);
              setOrder(undefined);
              setError('');
              setStatus('');
            }}
          />
          <span className={styles.unit}>{inputAsset}</span>
        </span>
      </label>

      <div className={styles.presets} role="group" aria-label={`Quick ${inputAsset} amounts`}>
        {PRESETS[inputAsset].map((preset) => (
          <button
            key={preset}
            type="button"
            disabled={frozen}
            aria-pressed={amountText === preset}
            onClick={() => {
              setAmountText(preset);
              setOrder(undefined);
              setError('');
              setStatus('');
            }}
          >
            {preset} {inputAsset}
          </button>
        ))}
      </div>

      <div className={styles.slippageRow}>
        <span>Max slippage</span>
        <div className={styles.slippageOptions} role="group" aria-label="Slippage tolerance">
          {SLIPPAGE_OPTIONS.map((option) => (
            <button
              key={option.bps}
              type="button"
              disabled={frozen}
              aria-pressed={slippageBps === option.bps}
              onClick={() => {
                setSlippageBps(option.bps);
                setOrder(undefined);
                setError('');
                setStatus('');
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {amountError && (
        <p role="alert" className={styles.error}>
          {amountError}
        </p>
      )}

      <dl className={styles.summary}>
        <div className={styles.summaryRow}>
          <dt>Platform fee ({(APPROVED_SWAP_FEE_BPS / 100).toFixed(1)}%)</dt>
          <dd>{feeUnits !== null ? `${formatUnits(feeUnits, decimals, decimals)} ${inputAsset}` : 'Included in swap'}</dd>
        </div>
        {order && (
          <>
            <div className={styles.summaryRow}>
              <dt>Estimated {symbol}</dt>
              <dd>
                {order.scaled
                  ? `${order.estimatedOut} base units (scaled)`
                  : `${formatUnits(BigInt(order.estimatedOut), order.outputDecimals, Math.min(6, order.outputDecimals))} ${symbol}`}
              </dd>
            </div>
            <div className={styles.summaryRow}>
              <dt>Minimum received</dt>
              <dd>
                {order.scaled
                  ? `${order.minimumOut} base units (scaled)`
                  : `${formatUnits(BigInt(order.minimumOut), order.outputDecimals, Math.min(6, order.outputDecimals))} ${symbol}`}
              </dd>
            </div>
            <div className={styles.summaryRow}>
              <dt>Price impact</dt>
              <dd>{priceImpactPct !== null && Number.isFinite(priceImpactPct) ? `${priceImpactPct.toFixed(3)}%` : '—'}</dd>
            </div>
            <div className={styles.summaryRow}>
              <dt>Network &amp; rent (SOL)</dt>
              <dd>
                ≤ {formatUnits(BigInt(order.solCost), 9, 6)} SOL
                {order.newAccounts > 0 ? ` (${order.newAccounts} new account${order.newAccounts > 1 ? 's' : ''})` : ''}
              </dd>
            </div>
            {order.feeAccountRent > 0 && (
              <div className={styles.summaryRow}>
                <dt>One-time fee ATA rent</dt>
                <dd>{formatUnits(BigInt(order.feeAccountRent), 9, 6)} SOL</dd>
              </div>
            )}
            <div className={styles.summaryRow}>
              <dt>Quote expires</dt>
              <dd>{secondsLeft}s</dd>
            </div>
          </>
        )}
      </dl>

      {availability === 'fee-account-missing' && !receipt && (
        <p className={styles.notice}>
          <AlertTriangle size={14} aria-hidden="true" />
          <span>
            The platform {inputAsset} fee account is not initialized yet. This first swap includes a one-time SOL rent
            deposit to create it, which may trigger an extra wallet warning until initialized.
          </span>
        </p>
      )}

      {order?.temporaryWsolAccount && (
        <p className={styles.status}>
          SOL is wrapped and unwrapped atomically in the same transaction; the temporary WSOL rent is refunded to your
          wallet.
        </p>
      )}

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {status && (
        <p role="status" className={styles.status}>
          {status}
        </p>
      )}

      {receipt ? (
        <>
          <a
            className={styles.primary}
            target="_blank"
            rel="noopener noreferrer"
            href={`https://solscan.io/tx/${encodeURIComponent(receipt)}`}
          >
            Check transaction on Solscan <ExternalLink size={14} aria-hidden="true" />
          </a>
          <button
            type="button"
            className={styles.secondary}
            disabled={busy}
            onClick={() => {
              try {
                if (lockKey && localStorage.getItem(lockKey) === receipt) {
                  localStorage.removeItem(lockKey);
                }
              } catch {
                /* ignore storage restrictions */
              }
              setReceipt('');
              setConfirmed(false);
              setStatus('');
              setError('');
              if (confirmed) setAmountText('');
            }}
          >
            I checked the result · Clear receipt
          </button>
        </>
      ) : !available ? (
        <>
          <p role="status" className={styles.status}>
            {availability ? unavailableMessages[availability] : 'Checking Solana mainnet availability…'}
          </p>
          {availability && (
            <button
              type="button"
              className={styles.secondary}
              onClick={() => {
                setAvailability(undefined);
                setAvailabilityAttempt((count) => count + 1);
              }}
            >
              <RefreshCw size={13} aria-hidden="true" />
              Retry mainnet check
            </button>
          )}
        </>
      ) : !wallet ? (
        <button type="button" className={styles.primary} onClick={() => setVisible(true)}>
          <Wallet size={15} aria-hidden="true" />
          Connect wallet to buy {symbol}
        </button>
      ) : !signTransaction || !navigator.locks ? (
        <p className={styles.error}>Use a wallet that supports transaction signing and a browser with Web Locks.</p>
      ) : (
        <button
          type="button"
          className={styles.primary}
          disabled={busy || !rawAmount || feeUnits === null}
          onClick={order ? executeSwap : reviewSwap}
        >
          <ArrowDownUp size={15} aria-hidden="true" />
          {busy
            ? 'Working…'
            : order
              ? `Buy ${symbol} · ${formatUnits(order.total, decimals, decimals)} ${inputAsset}`
              : `Review ${inputAsset} → ${symbol} swap`}
        </button>
      )}

      <div className={styles.footer}>
        <span>Pre-simulated · Non-custodial</span>
        <span style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <a href={`https://solscan.io/token/${encodeURIComponent(mint)}`} target="_blank" rel="noopener noreferrer">
            Solscan <ExternalLink size={11} aria-hidden="true" />
          </a>
          <a href={jupUrl} target="_blank" rel="noopener noreferrer">
            Jupiter <ExternalLink size={11} aria-hidden="true" />
          </a>
        </span>
      </div>
    </section>
  );
}

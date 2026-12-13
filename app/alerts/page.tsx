'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import DashboardShell from '@/components/DashboardShell';

interface AlertRule {
  id: number;
  mintAddress: string | null;
  alertType: string;
  thresholdValue: number | null;
  cooldownMinutes: number;
  lastTriggeredAt: number | null;
}
interface AlertEvent {
  id: number;
  mintAddress: string;
  alertType: string;
  thresholdValue: number;
  observedPriceUsd: number;
  source: string;
  observedAt: number;
  createdAt: number;
}

export default function AlertsPage() {
  const { data: session, status } = useSession();
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [events, setEvents] = useState<AlertEvent[]>([]);
  const [mint, setMint] = useState('');
  const [threshold, setThreshold] = useState('');
  const [direction, setDirection] = useState('price_above');
  const [cooldown, setCooldown] = useState('60');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch('/api/stocks/alerts', { cache: 'no-store', signal });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'Unable to load alerts');
    setRules(payload.alerts);
    setEvents(payload.events);
  }, []);

  const evaluate = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch('/api/stocks/alerts/evaluate', { method: 'POST', signal });
    const payload = await response.json();
    if (payload.events) setEvents(payload.events);
    if (!response.ok) throw new Error(payload.error || 'Unable to check prices');
    setChecked(payload.observedAt ? `CoinGecko observation: ${new Date(payload.observedAt).toLocaleString()} · ${payload.checked} tokens checked${payload.unavailable.length ? ` · ${payload.unavailable.length} unavailable` : ''}` : 'No price rules to check.');
  }, []);

  useEffect(() => {
    if (status === 'loading') return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    setLoading(true);
    setError(null);
    setRules([]);
    setEvents([]);
    const check = async () => {
      try {
        if (document.visibilityState === 'visible') {
          await load(controller.signal);
          await evaluate(controller.signal);
          if (!controller.signal.aborted) setError(null);
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to check alerts');
      } finally {
        if (!controller.signal.aborted) { setLoading(false); timer = setTimeout(check, 120_000); }
      }
    };
    void check();
    return () => { controller.abort(); if (timer) clearTimeout(timer); };
  }, [status, session?.user?.id, load, evaluate]);

  const create = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(null);
    try {
      const response = await fetch('/api/stocks/alerts', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mintAddress: mint.trim(), alertType: direction, thresholdValue: threshold, cooldownMinutes: cooldown }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Unable to create alert');
      setMint(''); setThreshold('');
      await load(); await evaluate();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to create alert'); }
    finally { setBusy(false); }
  };
  const remove = async (id: number) => {
    setBusy(true); setError(null);
    try {
      const response = await fetch('/api/stocks/alerts', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
      if (!response.ok) throw new Error('Unable to remove alert');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to remove alert'); }
    finally { setBusy(false); }
  };

  return <DashboardShell title="Alerts"><main className="min-h-screen p-4 md:p-6"><div className="mx-auto max-w-[1500px] space-y-5">
    <header><p className="text-xs uppercase tracking-[0.16em] text-terminal-accent">Personal</p><h1 className="mt-1 text-2xl font-bold text-white">Price alerts</h1>
      <p className="mt-2 text-sm text-terminal-secondary">CoinGecko prices are checked approximately every two minutes while this page is open. A continuously running server also checks alerts in the background; serverless instances may stop between requests. Events are saved here; external delivery is not configured. {status === 'authenticated' ? 'Alerts belong to your account.' : 'Guest alerts belong to this browser.'}</p></header>
    <form onSubmit={create} className="grid gap-3 rounded-lg border border-terminal-border bg-terminal-panel p-4 md:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr_auto]">
      <label className="text-xs text-terminal-secondary">Solana token mint<input aria-label="Solana token mint" required value={mint} onChange={(event) => setMint(event.target.value)} className="mt-1 h-10 w-full rounded border border-terminal-line bg-terminal-side px-3 text-white" /></label>
      <label className="text-xs text-terminal-secondary">Condition<select value={direction} onChange={(event) => setDirection(event.target.value)} className="mt-1 h-10 w-full rounded border border-terminal-line bg-terminal-side px-3 text-white"><option value="price_above">At or above</option><option value="price_below">At or below</option></select></label>
      <label className="text-xs text-terminal-secondary">Price (USD)<input type="number" step="any" min="0.000000000001" required value={threshold} onChange={(event) => setThreshold(event.target.value)} className="mt-1 h-10 w-full rounded border border-terminal-line bg-terminal-side px-3 text-white" /></label>
      <label className="text-xs text-terminal-secondary">Cooldown (minutes)<input type="number" min="5" max="10080" value={cooldown} onChange={(event) => setCooldown(event.target.value)} className="mt-1 h-10 w-full rounded border border-terminal-line bg-terminal-side px-3 text-white" /></label>
      <button disabled={busy || loading} className="self-end rounded bg-terminal-button px-4 py-3 text-xs font-semibold text-white disabled:opacity-50">Create alert</button>
    </form>
    {error && <p role="alert" className="text-sm text-[#f4a6a6]">{error}</p>}
    <p role="status" className="text-xs text-terminal-secondary">{loading ? 'Loading alerts…' : checked}</p>
    <section className="rounded-lg border border-terminal-border bg-terminal-panel p-4"><h2 className="font-semibold text-white">Alert rules</h2>
      {!loading && rules.length === 0 && <p className="mt-3 text-sm text-terminal-secondary">No alerts yet. Add a token mint and price above.</p>}
      <ul className="divide-y divide-terminal-border">{rules.map((rule) => <li key={rule.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><div><span className="break-all font-mono text-xs text-terminal-link">{rule.mintAddress || 'No mint'}</span><p className="mt-1 text-terminal-secondary">{rule.alertType === 'price_above' ? 'At or above' : rule.alertType === 'price_below' ? 'At or below' : `${rule.alertType} — evaluation unavailable`} {rule.thresholdValue !== null ? `$${rule.thresholdValue}` : ''} · cooldown {rule.cooldownMinutes} min</p></div><button type="button" disabled={busy} onClick={() => void remove(rule.id)} className="text-xs text-[#e47575]">Remove</button></li>)}</ul>
    </section>
    <section className="rounded-lg border border-terminal-border bg-terminal-panel p-4"><h2 className="font-semibold text-white">Recent events</h2>
      {!events.length && <p className="mt-3 text-sm text-terminal-secondary">No triggered alerts. Events appear after a matching available price observation.</p>}
      <ul className="divide-y divide-terminal-border">{events.map((event) => <li key={event.id} className="py-3 text-sm text-[#cbd5e1]"><p className="break-all font-mono text-xs text-terminal-link">{event.mintAddress}</p><p className="mt-1">${event.observedPriceUsd} {event.alertType === 'price_above' ? 'at or above' : 'at or below'} ${event.thresholdValue}</p><p className="mt-1 text-xs text-terminal-secondary">{event.source} · observed {new Date(event.observedAt).toLocaleString()} · detected {new Date(event.createdAt).toLocaleString()}</p></li>)}</ul>
    </section>
  </div></main></DashboardShell>;
}

'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, parsePortfolioImport } from '@/lib/portfolioImportFormat';
import type { PortfolioType } from '@/lib/portfolioDb';
import { ShimmeringText } from '@/components/bklit/shimmering-text';

type Draft = { name: string; items: ReturnType<typeof parsePortfolioImport> };
const sample = {
  stocks: [{ symbol: 'NVDA', quantity: '2' }, { symbol: 'AAPL', quantity: '1' }],
  crypto: [
    { mint: 'So11111111111111111111111111111111111111112', quantity: '2' },
    { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', quantity: '25' },
  ],
};

export default function PortfolioJsonImport({ type, portfolioId, sessionId, premium, onImported }:
  { type: PortfolioType; portfolioId: string; sessionId: string; premium: boolean; onImported: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.location.hash === '#json-import') section.current?.scrollIntoView();
  }, []);

  async function selectFile(file?: File) {
    setDraft(null);
    setError('');
    setResult('');
    if (!file) return;
    setBusy(true);
    try {
      if (!file.name.toLowerCase().endsWith('.json') || file.size > MAX_IMPORT_BYTES) {
        throw new Error('Choose a .json file up to 16 KB.');
      }
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error('This file does not contain valid JSON.');
      }
      setDraft({ name: file.name, items: parsePortfolioImport(data, type) });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to read the file.');
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy) return;
    setBusy(true);
    setError('');
    setResult('');
    try {
      const response = await fetch(`/api/demo-portfolios/${portfolioId}/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: draft.items, sessionId }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Unable to import the file.');
      setResult(payload.repeated
        ? 'These positions were already imported in this demo session.'
        : `Imported ${payload.imported} simulated buys. See Holdings and History.`);
      setDraft(null);
      if (!payload.repeated) onImported();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to import the file.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section ref={section} id="json-import" aria-labelledby="json-import-title" className="scroll-mt-24 rounded-xl border border-terminal-outline bg-terminal-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="json-import-title" className="font-semibold text-white">JSON batch import</h2>
        <span className="rounded-full bg-terminal-tint px-2 py-1 text-[11px] font-semibold text-terminal-link">Premium</span>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-terminal-secondary">
        Add up to {MAX_IMPORT_ROWS} {type === 'stocks' ? 'tokenized stocks by ticker or mint' : 'Solana tokens by mint'} in one batch using virtual cash.
      </p>
      <a
        className="mt-2 inline-block text-sm text-terminal-link underline underline-offset-4"
        href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(sample[type], null, 2))}`}
        download={`demo-${type}-example.json`}
      >
        Download example JSON
      </a>
      {!premium ? (
        <div className="mt-4">
          <Link href="/pricing" className="inline-block rounded-lg bg-terminal-tint px-3 py-2 text-sm font-semibold text-terminal-link">
            View Premium plan
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-3">
          <label className="block text-xs font-semibold text-terminal-secondary" htmlFor="portfolio-json-file">Choose a JSON file</label>
          <input id="portfolio-json-file" className="block w-full text-xs text-terminal-secondary file:mr-2 file:rounded-md file:border-0 file:bg-terminal-tint file:px-3 file:py-2 file:text-terminal-link"
            type="file" accept=".json,application/json" disabled={busy}
            onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void selectFile(file); }}
          />
          {draft && (
            <div className="rounded-lg border border-terminal-border bg-terminal-side p-3">
              <p className="truncate text-xs font-semibold text-white">{draft.name}</p>
              <ul aria-label="Positions to import" className="mt-2 max-h-44 divide-y divide-terminal-border overflow-auto">
                {draft.items.map((item) => (
                  <li key={item.mint ?? item.symbol} className="flex items-center justify-between gap-3 py-2 font-mono text-xs text-terminal-secondary">
                    <span className="break-all">{item.mint ?? item.symbol}</span>
                    <span className="shrink-0">{item.quantity} units</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-terminal-muted">All buys use fresh quotes, simulated fees and slippage.</p>
            </div>
          )}
          <button type="submit" disabled={busy || !draft} className="rounded-lg bg-terminal-button px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
            Confirm simulated buys
          </button>
          {busy && <span role="status" className="block text-xs text-terminal-secondary"><ShimmeringText text="Checking import…" /></span>}
          {error && <p role="alert" className="text-sm text-[#f4a6a6]">{error}</p>}
          {result && <p role="status" className="text-sm text-terminal-link">{result}</p>}
        </form>
      )}
    </section>
  );
}

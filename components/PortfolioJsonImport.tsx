'use client';

import Link from 'next/link';
import { useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  DEFAULT_IMPORT_BUDGET_USD, FULL_WEIGHT, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS,
  inspectWeightedImport, parseImportBudget, type AllocationPreview, type ImportRowIssue,
} from '@/lib/portfolioImportFormat';
import { centsToUsdString, priceUnitsToCents, quantityUnitsToString } from '@/lib/portfolioAccounting';
import type { PortfolioType } from '@/lib/portfolioDb';
import { ShimmeringText } from '@/components/bklit/shimmering-text';
import { PieChart } from '@/components/bklit/charts/pie-chart';
import { PieSlice } from '@/components/bklit/charts/pie-slice';
import { BeamCard, OrbLoader } from '@/components/Preloader';
import stockExample from '@/public/examples/demo-stocks-example.json';
import cryptoExample from '@/public/examples/demo-crypto-example.json';

const sample = { stocks: stockExample, crypto: cryptoExample };
const maxFileKb = MAX_IMPORT_BYTES / 1024;
type ImportFile = { name: string; items: unknown[] };
type ImportResult = { imported: number; repeated: boolean; excluded: ImportRowIssue[]; remainingUsd?: string };

function ExcludedRows({ issues }: { issues: ImportRowIssue[] }) {
  if (!issues.length) return null;
  return (
    <div role="alert" className="rounded-xl border border-terminal-danger/40 bg-terminal-danger/10 p-3 text-sm">
      <p className="font-semibold text-[#f4a6a6]">{issues.length} {issues.length === 1 ? 'row cannot be imported' : 'rows cannot be imported'}</p>
      <ul className="mt-2 max-h-48 space-y-2 overflow-auto text-xs text-terminal-secondary">
        {issues.map(({ row, mint, message }) => (
          <li key={row} className="min-w-0">
            <span className="font-semibold text-white">Row {row}</span> · {message}
            {mint && <code className="mt-0.5 block break-all text-terminal-muted">{mint}</code>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function PortfolioJsonImport({ type, portfolioId, sessionId, premium, onImported }:
  { type: PortfolioType; portfolioId: string; sessionId: string; premium: boolean; onImported: () => void }) {
  const [files, setFiles] = useState<ImportFile[]>([]);
  const [budget, setBudget] = useState(DEFAULT_IMPORT_BUDGET_USD);
  const [preview, setPreview] = useState<AllocationPreview | null>(null);
  const [expired, setExpired] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'reading' | 'previewing' | 'importing'>('idle');
  const [fileProgress, setFileProgress] = useState({ checked: 0, total: 0 });
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const section = useRef<HTMLElement>(null);
  const resultNotice = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const busy = phase !== 'idle';
  const items = files.flatMap(file => file.items);
  const inspection = items.length ? inspectWeightedImport(items) : null;
  const weight = inspection?.totalWeight ?? 0n;
  const remainingWeight = FULL_WEIGHT - weight;
  const exceedsAllocation = remainingWeight < 0n;
  const weightDifference = quantityUnitsToString(exceedsAllocation ? -remainingWeight : remainingWeight);
  const allocationIncomplete = items.length > 0 && remainingWeight !== 0n;
  const budgetCents = parseImportBudget(budget);
  const canReview = Boolean(inspection?.rows.length) && !exceedsAllocation && budgetCents !== null;
  const remainingUsd = budgetCents === null ? null : centsToUsdString(priceUnitsToCents(
    budgetCents * (exceedsAllocation ? -remainingWeight : remainingWeight),
  ));
  const allocationChart = [
    { label: 'Allocated', value: Number(exceedsAllocation ? FULL_WEIGHT : weight),
      color: exceedsAllocation ? '#f59e0b' : 'rgb(var(--tm-accent))' },
    { label: 'Unallocated', value: Number(exceedsAllocation ? 0n : remainingWeight), color: 'rgb(var(--tm-outline))' },
  ];
  const confirmable = Boolean(preview?.previewToken) && !expired;
  const activeStep = result ? 3 : confirmable ? 2 : canReview && phase !== 'reading' ? 1 : 0;
  const progressLabel = {
    idle: '',
    reading: `Checking files (${fileProgress.checked}/${fileProgress.total})…`,
    previewing: 'Checking assets and fetching USD market prices…',
    importing: 'Saving your simulated positions…',
  }[phase];
  const actionLabel = confirmable
    ? (preview?.excluded.length || remainingWeight > 0n ? 'Import available positions' : 'Import into demo portfolio')
    : preview ? 'Refresh prices and review' : 'Review allocation';
  const progress = busy && (
    <BeamCard size="line" active={!reduceMotion} borderRadius={12} strength={0.4}>
      <div role="status" className="space-y-2 rounded-xl bg-terminal-bg/85 p-3 text-sm font-medium text-terminal-secondary">
        <div className="flex items-center gap-2.5">
          <span aria-hidden="true" className="hidden shrink-0 motion-safe:inline-flex">
            <OrbLoader state={phase === 'importing' ? 'working' : 'searching'} size={20} />
          </span>
          <ShimmeringText text={progressLabel} className="min-w-0 whitespace-normal leading-snug" />
        </div>
        <progress aria-label={progressLabel} max={phase === 'reading' ? fileProgress.total : undefined}
          value={phase === 'reading' ? fileProgress.checked : undefined} className="block h-1.5 w-full accent-terminal-link" />
      </div>
    </BeamCard>
  );

  useEffect(() => {
    if (window.location.hash === '#json-import') section.current?.scrollIntoView();
  }, []);

  useEffect(() => {
    if (!preview || preview.expiresAt === null) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, preview.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [preview]);

  useEffect(() => {
    if (result) resultNotice.current?.focus();
  }, [result]);

  function invalidatePreview() {
    setPreview(null);
    setExpired(false);
    setResult(null);
    setError('');
  }

  async function addFiles(selected: File[]) {
    if (!selected.length) return;
    invalidatePreview();
    setFileProgress({ checked: 0, total: selected.length });
    setPhase('reading');
    try {
      if (files.length + selected.length > MAX_IMPORT_ROWS) throw new Error('Too many files for one import.');
      const added: ImportFile[] = [];
      for (const file of selected) {
        if (!file.name.toLowerCase().endsWith('.json') || file.size > MAX_IMPORT_BYTES) {
          throw new Error(`${file.name}: choose a .json file up to ${maxFileKb} KB.`);
        }
        try {
          const raw: unknown = JSON.parse(await file.text());
          inspectWeightedImport(raw);
          added.push({ name: file.name, items: raw as unknown[] });
        } catch (reason) {
          const detail = reason instanceof SyntaxError ? 'Invalid JSON.' : (reason as Error).message;
          throw new Error(`${file.name}: ${detail}`);
        }
        setFileProgress({ checked: added.length, total: selected.length });
      }
      inspectWeightedImport([...items, ...added.flatMap(file => file.items)]);
      setFiles([...files, ...added]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to read the selected files.');
    } finally {
      setPhase('idle');
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canReview) return;
    const confirming = confirmable && preview?.previewToken;
    setPhase(confirming ? 'importing' : 'previewing');
    setError('');
    setResult(null);
    try {
      const response = await fetch(`/api/demo-portfolios/${portfolioId}/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(confirming
          ? { action: 'confirm', sessionId, previewToken: confirming }
          : { action: 'preview', sessionId, budgetUsd: budget, items, allowPartial: true }),
      });
      const payload = await response.json();
      if (!response.ok) {
        if (confirming && response.status === 409) setExpired(true);
        throw new Error(payload.error || 'Unable to import the portfolio.');
      }
      if (confirming || payload.repeated) {
        invalidatePreview();
        setFiles([]);
        setResult({
          imported: payload.imported, repeated: payload.repeated, excluded: preview?.excluded ?? [],
          remainingUsd: preview?.remainingUsd,
        });
        if (!payload.repeated) onImported();
      } else {
        setExpired(false);
        setPreview(payload);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to import the portfolio.');
    } finally {
      setPhase('idle');
    }
  }

  return (
    <section ref={section} id="json-import" aria-labelledby="json-import-title" className="min-w-0 scroll-mt-24 rounded-2xl border border-terminal-outline bg-terminal-panel shadow-xl shadow-black/10">
      <div className="rounded-t-2xl border-b border-terminal-border bg-gradient-to-br from-terminal-tint via-terminal-panel to-terminal-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="json-import-title" className="text-xl font-semibold tracking-tight text-white">JSON batch import</h2>
          <span className="rounded-md border border-terminal-outline bg-terminal-bg/50 px-2 py-1 text-[11px] font-semibold text-terminal-link">Premium</span>
        </div>
        <p className="mt-2 max-w-lg text-sm leading-relaxed text-terminal-secondary">
          Import up to <strong className="font-semibold text-white">{MAX_IMPORT_ROWS} assets</strong> across JSON files. Set weights up to 100% and review which positions can be imported.
        </p>
      </div>
      <div className="space-y-4 p-4 sm:p-5">
        <div className="rounded-xl border border-terminal-border bg-terminal-bg/45 px-3 py-2.5">
          <a className="text-xs font-semibold text-terminal-link underline-offset-4 hover:underline"
            href={`/examples/demo-${type}-example.json`} download>
            Download example JSON
          </a>
          <p className="mt-2 text-xs leading-relaxed text-terminal-secondary">
            Use a JSON array of objects with <code>mint</code> and <code>weight</code>. {type === 'stocks'
              ? <>Use the Solana mint address of a verified tokenized stock.</>
              : <>Use the token’s Solana mint address.</>}
            {' '}Set <code>weight</code> to a percentage such as <code>{'"12.5"'}</code> for 12.5%.
          </p>
          <details className="mt-2 text-xs">
            <summary className="cursor-pointer text-terminal-link">Preview example</summary>
            <pre className="mt-2 whitespace-pre-wrap break-all rounded-md bg-terminal-bg p-2 text-terminal-secondary">{JSON.stringify(sample[type], null, 2)}</pre>
          </details>
        </div>
        {!premium ? (
          <Link href="/pricing" className="inline-block rounded-lg bg-terminal-tint px-3 py-2 text-sm font-semibold text-terminal-link">
            View Premium plan
          </Link>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <ol aria-label="Import steps" className="grid grid-cols-3 gap-2 text-xs">
              {['Add files', 'Review', 'Import'].map((label, index) => (
                <li key={label} aria-current={index === activeStep ? 'step' : undefined}
                  className={`border-b-2 px-1 pb-2 text-center ${index === activeStep
                    ? 'border-terminal-link font-semibold text-terminal-link'
                    : index < activeStep ? 'border-terminal-outline text-terminal-secondary' : 'border-terminal-border text-terminal-muted'}`}>
                  {index < activeStep && <span aria-label="Completed">✓ </span>}{label}
                </li>
              ))}
            </ol>
            <div>
              <label className="block text-xs font-semibold text-white" htmlFor="portfolio-json-budget">Portfolio budget (USD)</label>
              <div className="relative mt-2">
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center font-mono text-sm text-terminal-muted">$</span>
                <input id="portfolio-json-budget" type="number" min="0.01" max="1000000" step="0.01" required
                  aria-describedby="portfolio-json-budget-help" disabled={busy} value={budget}
                  onChange={(event) => { invalidatePreview(); setBudget(event.currentTarget.value); }}
                  className="w-full rounded-xl border border-terminal-border bg-terminal-bg/70 py-2.5 pl-7 pr-3 font-mono text-sm tabular-nums text-white" />
              </div>
              <p id="portfolio-json-budget-help" className="mt-1 text-xs text-terminal-muted">The budget comes from your available virtual cash.</p>
            </div>
            <div className="rounded-xl border border-dashed border-terminal-outline bg-terminal-bg/40 p-3.5">
              <input id="portfolio-json-file" aria-describedby="portfolio-json-file-limit" className="peer sr-only"
                type="file" accept=".json,application/json" multiple disabled={busy}
                onChange={(event) => { const selected = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ''; void addFiles(selected); }}
              />
              <label htmlFor="portfolio-json-file"
                className="inline-flex cursor-pointer rounded-lg border border-terminal-outline bg-terminal-tint px-3 py-2 text-sm font-semibold text-terminal-link transition-colors hover:bg-terminal-hover peer-focus-visible:ring-2 peer-focus-visible:ring-terminal-link peer-disabled:cursor-wait peer-disabled:opacity-50">
                {result ? 'Choose another JSON file' : files.length ? 'Add more JSON files' : 'Choose JSON files'}
              </label>
              <p id="portfolio-json-file-limit" className="mt-2 text-xs text-terminal-muted">.json · Up to {maxFileKb} KB per file</p>
              {phase === 'reading' && <div className="mt-3">{progress}</div>}
              {files.length > 0 && phase !== 'reading' && (
                <>
                  <p role="status" className="mt-3 text-sm font-medium text-terminal-success">
                    {files.length} {files.length === 1 ? 'file' : 'files'} checked · {items.length} {items.length === 1 ? 'asset' : 'assets'} read
                  </p>
                  <progress aria-label="Selected file checks complete" value={files.length} max={files.length}
                    className="mt-2 block h-2 w-full accent-terminal-success" />
                  <ul aria-label="Selected files" className="mt-1 max-h-40 divide-y divide-terminal-border overflow-auto">
                    {files.map((file, index) => (
                      <li key={index} className="flex items-center justify-between gap-2 py-2 text-xs text-terminal-secondary">
                        <span className="break-all">{file.name} · {file.items.length} {file.items.length === 1 ? 'asset' : 'assets'}</span>
                        <button type="button" disabled={busy} aria-label={`Remove ${file.name}`} className="text-terminal-link"
                          onClick={() => { invalidatePreview(); setFiles(files.filter((_, fileIndex) => fileIndex !== index)); }}>
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            {!result && <>
              <div className="grid grid-cols-[minmax(0,1fr)_76px] items-center gap-3 rounded-xl border border-terminal-border bg-terminal-bg/70 px-3 py-2">
                <dl aria-label="Allocation totals" aria-live="polite" className="min-w-0 space-y-2 text-xs">
                  <div>
                    <dt className="text-terminal-secondary">Total allocation</dt>
                    <dd className="mt-0.5 break-words font-mono text-xl font-semibold tabular-nums text-white">{preview?.totalWeight ?? quantityUnitsToString(weight)}%</dd>
                  </div>
                  <div>
                    <dt className="text-terminal-secondary">{exceedsAllocation ? 'Over budget' : 'Unallocated budget'}</dt>
                    <dd className="mt-0.5 break-words font-mono text-sm tabular-nums text-white">
                      {remainingUsd === null ? '—' : `$${preview?.remainingUsd ?? remainingUsd}`}
                    </dd>
                  </div>
                </dl>
                <div aria-hidden="true" data-testid="import-allocation-chart" className="pointer-events-none h-[76px] w-[76px]">
                  <PieChart data={allocationChart} size={76} innerRadius={26} hoverOffset={1} padAngle={0.035}>
                    {allocationChart.map(({ label }, index) => (
                      <PieSlice key={label} index={index} animate={!reduceMotion} hoverEffect="none" />
                    ))}
                  </PieChart>
                </div>
              </div>
              {allocationIncomplete && phase === 'idle' && !preview && (
                <div role="alert" className="rounded-lg border border-terminal-danger/40 bg-terminal-danger/10 p-3 text-sm">
                  <p className="font-semibold text-[#f4a6a6]">Full allocation requires 100%</p>
                  <p className="mt-1 text-terminal-secondary">
                    {exceedsAllocation ? `Allocation exceeds 100% by ${weightDifference}%.` : `Add ${weightDifference}% to reach 100%.`}
                  </p>
                  <p className="mt-1 text-terminal-secondary">
                    {exceedsAllocation
                      ? 'Replace or remove a file to bring the combined allocation to 100%.'
                      : 'You can review the available positions now and keep the unused budget in cash.'}
                  </p>
                </div>
              )}
              <ExcludedRows issues={preview?.excluded ?? inspection?.issues ?? []} />
              {preview && preview.rows.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-white">Review your allocation</h3>
                  <p className="text-xs text-terminal-secondary">
                    {preview.rows.length} {preview.rows.length === 1 ? 'position' : 'positions'} ready · {preview.importableWeight}% allocated · ${preview.remainingUsd} stays in cash
                  </p>
                  <div tabIndex={0} role="region" aria-label="Allocation preview" className="max-h-80 overflow-auto rounded-xl border border-terminal-border">
                    <table className="w-full whitespace-nowrap text-left text-xs">
                      <thead className="sticky top-0 bg-terminal-side text-terminal-secondary">
                        <tr>{['Symbol', 'Weight', 'Price (USD)', 'Allocated (USD)', 'Quantity'].map(label => (
                          <th key={label} scope="col" className="px-2 py-2 font-medium">{label}</th>
                        ))}</tr>
                      </thead>
                      <tbody className="divide-y divide-terminal-border text-terminal-secondary">
                        {preview.rows.map(row => (
                          <tr key={row.mint}>
                            <th scope="row" className="px-2 py-2 text-white">{row.symbol}</th>
                            <td className="px-2 py-2">{row.weight}%</td>
                            <td className="px-2 py-2">${row.priceUsd}</td>
                            <td className="px-2 py-2">${row.allocatedUsd}</td>
                            <td className="px-2 py-2">{row.quantity}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-xs text-terminal-muted">Quantities round down to eight decimal places. Cash settles in cents, so a small amount can remain unallocated.</p>
                </div>
              )}
              <div className="space-y-2.5 border-t border-terminal-outline pt-3">
                {busy ? (phase !== 'reading' && progress) : (
                  <p id="portfolio-import-action-help" className="text-xs text-terminal-secondary">
                    {!items.length ? 'Choose a JSON file to start.'
                      : budgetCents === null ? 'Enter a valid USD budget.'
                      : exceedsAllocation ? 'Reduce the total weight to 100% or less before review.'
                      : !inspection?.rows.length ? 'Correct at least one row before review.'
                      : expired ? 'The previous quote is out of date. Refresh prices to get a new preview.'
                      : confirmable ? 'Confirm to add the positions in the preview as simulated buys.'
                      : preview ? 'No positions are ready to import. Correct the rows or refresh to check prices again.'
                      : 'Check available positions, prices and quantities before importing.'}
                  </p>
                )}
                <button type="submit" disabled={busy || !canReview}
                  aria-describedby={busy ? undefined : 'portfolio-import-action-help'}
                  className="w-full rounded-xl bg-terminal-button px-3 py-3 text-sm font-semibold text-white transition-colors enabled:hover:bg-terminal-button/80 disabled:opacity-50">
                  {phase === 'importing' ? 'Importing portfolio…' : phase === 'previewing' ? 'Preparing preview…' : actionLabel}
                </button>
              </div>
            </>}
            {error && <p role="alert" className="whitespace-pre-line break-words rounded-lg border border-terminal-danger/40 bg-terminal-danger/10 p-3 text-sm text-[#f4a6a6]">{error}</p>}
            {result && (
              <div ref={resultNotice} tabIndex={-1} className="rounded-lg border border-terminal-success/40 bg-terminal-success/10 p-3">
                <div role="status">
                  <p className="font-semibold text-terminal-success">
                    {result.repeated ? 'Portfolio already imported'
                      : result.excluded.length ? 'Available positions imported' : 'Portfolio imported successfully'}
                  </p>
                  <p className="mt-1 text-sm text-terminal-secondary">
                    {result.repeated ? 'This allocation is already in your demo portfolio.'
                      : `${result.imported} simulated ${result.imported === 1 ? 'buy was' : 'buys were'} added to your demo portfolio.`}
                  </p>
                  {!result.repeated && result.remainingUsd && result.remainingUsd !== '0.00' && (
                    <p className="mt-1 text-xs text-terminal-secondary">${result.remainingUsd} of this budget stayed in cash.</p>
                  )}
                </div>
                <a href="#demo-portfolio-holdings" className="mt-3 inline-block text-sm font-semibold text-terminal-link underline underline-offset-4">View holdings</a>
                {result.excluded.length > 0 && <div className="mt-3"><ExcludedRows issues={result.excluded} /></div>}
              </div>
            )}
          </form>
        )}
      </div>
    </section>
  );
}

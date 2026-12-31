'use client';

import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, RotateCcw, SearchX } from 'lucide-react';
import type { PoolKind } from '@/lib/launchpadSample';
import { emptyFilters, filterLaunchGroups, pageRange, sortedPools, turnover, volumeTotals, type SortKey, type PoolRow, type PoolGroup as Group } from '@/lib/launchpadFilters';
import AssetLogo from '@/components/AssetLogo';
import { DexLogo } from '@/components/DexLogo';
import { formatUsd } from '@/lib/tokenDisplay';
import { Graduation } from './Graduation';
import './graduation.css';
import styles from './launchpads.module.css';

const utc = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

function Share({ label, value, total, showTotal }: { label: string; value: number; total: number; showTotal?: boolean }) {
  const percent = total ? 100 * value / total : null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {percent === null ? 'N/A' : value}{showTotal && total > 0 && <small> / {total}</small>}
        {percent !== null && (
          <span className={styles.ring}>
            <svg viewBox="0 0 48 48" fill="none" strokeWidth="3" aria-hidden="true">
              <circle cx="24" cy="24" r="21" stroke="var(--edge)" />
              <circle cx="24" cy="24" r="21" stroke="currentColor" pathLength="100"
                strokeDasharray={percent + ' 100'} transform="rotate(-90 24 24)" />
            </svg>
            {Number(percent.toFixed(1))}%
          </span>
        )}
      </dd>
    </div>
  );
}

function money(value: number | null) {
  return value !== null && value >= 1 && value < 1000 ? '$' + value.toFixed(2) : formatUsd(value);
}

function Pair({ row, logo }: { row: Group['rows'][number]; logo?: string }) {
  const separator = row.name.indexOf(' / ');
  const base = separator < 0 ? row.name : row.name.slice(0, separator);
  const quote = separator < 0 ? '' : row.name.slice(separator + 3);
  return (
    <div className={styles.pair}>
      <span className="relative inline-flex shrink-0" aria-hidden="true">
        <AssetLogo src={row.baseImage} symbol={base} size={36} />
        {row.quoteImage && <span className="absolute -bottom-1 -right-1 inline-flex rounded-full bg-terminal-panel p-0.5">
          <AssetLogo src={row.quoteImage} symbol={quote || '?'} size={16} />
        </span>}
      </span>
      <div>
        <a href={'https://www.geckoterminal.com/solana/pools/' + encodeURIComponent(row.address)}>
          {base}{quote && <span> / {quote}</span>} <span aria-hidden="true">↗</span>
        </a>
        <div className="mt-1 flex items-center gap-1.5 text-xs text-terminal-muted">
          <span aria-hidden="true"><DexLogo dexName={row.dex} dexLogo={logo} size={15} /></span>
          {row.venue}
        </div>
      </div>
    </div>
  );
}

function PoolTable({ rows, launches, logos, newest, requested, setPage }: {
  requested: number; setPage: (page: number) => void;
  rows: PoolRow[]; launches: boolean; logos: Map<string, string | undefined>; newest: boolean;
}) {
  const columns: [SortKey, string][] = [
    ['name', 'Pair'], ['created', 'Pool created'], ['volume', '24h volume'], ['reserve', 'Liquidity'],
    launches ? ['graduation', 'Token graduation'] : ['turnover', '24h vol / liquidity'],
  ];
  const [key, setKey] = useState<SortKey>(newest ? 'created' : 'volume');
  const [ascending, setAscending] = useState(false);
  const [size, setSize] = useState(25);
  const top = useRef<HTMLDivElement>(null);
  const { pages, page, start, end } = pageRange(rows.length, requested, size);
  function jump(target: number) {
    setPage(target);
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: 'start' });
  }
  const neighbors = Array.from({ length: pages }, (_, i) => i + 1)
    .filter(n => n === 1 || n === pages || Math.abs(page - n) <= 1);
  const previous = <button type="button" aria-label="Previous page" disabled={page === 1} onClick={() => jump(page - 1)}>
    <ChevronLeft size={17} />
  </button>;
  const nextPage = <button type="button" aria-label="Next page" disabled={page === pages} onClick={() => jump(page + 1)}>
    <ChevronRight size={17} />
  </button>;
  const sorted = sortedPools(rows, key, ascending);
  const count = rows.length;
  const Direction = ascending ? ArrowUp : ArrowDown;
  function sort(next: SortKey) {
    setAscending(key === next ? !ascending : next === 'name' || next === 'venue');
    setKey(next);
    setPage(1);
  }
  return (
    <section className={styles.venue}>
      <div className={styles.tools} ref={top} tabIndex={-1}>
        <h2>{launches ? 'Token launches' : 'Trading pairs'}</h2>
        <span className={styles.range} role="status">{start + 1}–{end} of {count}</span>
        <select aria-label="Sort by" value={key} onChange={e => sort(e.target.value as SortKey)}>
          {columns.map(([field, label]) => <option key={field} value={field}>{label}</option>)}
          <option value="venue">{launches ? 'Launchpad' : 'DEX'}</option>
        </select>
        <button type="button" aria-label={ascending ? 'Sort descending' : 'Sort ascending'} onClick={() => sort(key)}>
          <Direction size={16} />
        </button>
        {pages > 1 && <nav aria-label="Quick paging" className={styles.pager}>{previous}{nextPage}</nav>}
      </div>
      <table className={styles.pools} aria-label={launches ? 'Token launches' : 'Trading pairs'}>
        <thead>
          <tr>
            {columns.map(([field, label]) => (
              <th key={field} scope="col" aria-sort={key === field ? (ascending ? 'ascending' : 'descending') : undefined}>
                <button type="button" onClick={() => sort(field)}>
                  {label} {field === key ? <Direction size={14} /> : <ArrowUpDown size={13} />}
                </button>
              </th>
            ))}
            <th scope="col">History</th>
          </tr>
        </thead>
        <tbody>{sorted.slice(start, end).map(row => (
          <tr key={row.address}>
            <td><Pair row={row} logo={logos.get(row.venue)} /></td>
            <td data-label="Pool created">
              {row.created === null ? 'N/A' : <time dateTime={new Date(row.created).toISOString()}>
                {utc(row.created).slice(0, 10)} <span>{utc(row.created).slice(11)}</span>
              </time>}
            </td>
            <td data-label="24h volume">{money(row.volume)}</td>
            <td data-label="Liquidity">{money(row.reserve)}</td>
            {launches
              ? <td data-label="Token graduation"><Graduation {...row} /></td>
              : <td data-label="24h vol / liquidity">{turnover(row) === null ? 'N/A' : turnover(row)?.toFixed(2) + '×'}</td>}
            <td>{row.mint ? <a className={styles.lifecycle} href={'/analytics/lifecycle?mint=' + row.mint}>
              Lifecycle <span aria-hidden="true">→</span>
            </a> : 'N/A'}</td>
          </tr>
        ))}</tbody>
      </table>
      <div className={styles.bottom}>
        <label>Rows per page
          <select value={size} onChange={e => { setSize(Number(e.target.value)); jump(1); }}>
            {[10, 25, 50, 100].map(n => <option key={n}>{n}</option>)}
          </select>
        </label>
        <span>{start + 1}–{end} of {count}</span>
        <nav aria-label="Pagination" className={styles.pager}>
          {previous}
          {neighbors.map((n, i) => (
            <span className={styles.step} key={n}>
              {n - neighbors[i - 1] > 1 && <span aria-hidden="true">…</span>}
              <button type="button" aria-label={'Page ' + n} aria-current={n === page ? 'page' : undefined}
                onClick={() => jump(n)}>{n}</button>
            </span>
          ))}
          {nextPage}
        </nav>
      </div>
    </section>
  );
}

export function PoolList({ sample, checkedAt, kind, newest }: { newest: boolean; sample: Group[]; checkedAt: number; kind: PoolKind }) {
  const launches = kind === 'launchpads';
  const [filters, updateFilters] = useState(emptyFilters);
  const [requested, setPage] = useState(1);
  function setFilters(next: typeof emptyFilters) {
    updateFilters(next);
    setPage(1);
  }
  const active = Object.values(filters).some(Boolean);
  const groups = active ? filterLaunchGroups(sample, filters, checkedAt) : sample;
  const count = (list: Group[]) => list.reduce((sum, g) => sum + g.rows.length, 0);
  const total = count(groups);
  const rows = groups.flatMap(g => g.rows);
  const liquidity = volumeTotals(rows.map(row => ({ volume: row.reserve }))).volume;
  const mints = new Set(rows.flatMap(row => row.mint ? [row.mint] : []));
  const reported = new Set(rows.flatMap(row =>
    row.mint && (row.completed !== null || row.graduation !== null) ? [row.mint] : []));
  const venues = new Set(sample.map(g => g.venue));
  const reset = () => setFilters(emptyFilters);
  return (
    <>
      <div className={styles.filters} role="group" aria-label="Pool filters">
        <label>Venue
          <select value={filters.venue} onChange={e => setFilters({ ...filters, venue: e.target.value })}>
            <option value="">{launches ? 'All launchpads' : 'All DEXs'}</option>
            {filters.venue && !venues.has(filters.venue) && <option value={filters.venue}>{filters.venue} (0)</option>}
            {sample.map(group => <option key={group.venue} value={group.venue}>{group.venue} ({group.rows.length})</option>)}
          </select>
        </label>
        {(['liquidity', 'volume'] as const).map(field => <label key={field}>
          {field === 'liquidity' ? 'Min liquidity' : 'Min 24h volume'}
          <span><span aria-hidden="true">$</span>
            <input type="number" min="0" step="any" inputMode="decimal" placeholder="Any" value={filters[field]}
              onChange={e => setFilters({ ...filters, [field]: e.target.valueAsNumber < 0 ? '' : e.target.value })} />
          </span>
        </label>)}
        <label>Pool age
          <select value={filters.age} onChange={e => setFilters({ ...filters, age: e.target.value })}>
            <option value="">Any age</option>
            <option value="1">Last hour</option>
            <option value="6">Last 6 hours</option>
            <option value="24">Last 24 hours</option>
            <option value="168">Last 7 days</option>
            <option value="720">Last 30 days</option>
          </select>
        </label>
        <button type="button" onClick={reset} disabled={!active}><RotateCcw size={14}/> Reset</button>
      </div>
      <span role="status" className="sr-only">{total} matching pools</span>
      {total === 0 ? <div className={styles.noMatches}>
        <SearchX size={26} aria-hidden="true" />
        <strong>No pools match these filters</strong>
        <button type="button" onClick={reset}>Clear filters</button>
      </div> : <>
        <dl className={styles.stats}>
          <div>
            <dt>Unique pools</dt>
            <dd>{total}{active && <small> / {count(sample)}</small>}
              <svg aria-hidden="true" viewBox="0 0 48 48" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
                {[12, 6, 0].map(y => <path key={y} transform={'translate(0 ' + y + ')'} fill="currentColor"
                  fillOpacity={0.12 + y / 70} d="M4 18 24 7l20 11-20 11Z" />)}
              </svg>
            </dd>
          </div>
          <div><dt>24h volume</dt><dd>{money(volumeTotals(rows).volume)}</dd></div>
          <div><dt>Total liquidity</dt><dd>{money(liquidity)}</dd></div>
          {launches ? <Share label="Mints with curve data" value={reported.size} total={mints.size} showTotal />
            : <div><dt>DEXs</dt><dd>{groups.length}</dd></div>}
        </dl>
        <PoolTable requested={requested} setPage={setPage} rows={rows} launches={launches} newest={newest} logos={new Map(groups.map(g => [g.venue, g.logo]))} />
      </>}
    </>
  );
}

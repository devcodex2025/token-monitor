'use client';

import { useState } from 'react';
import type { launchGroups } from '@/lib/launchpads';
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
            {Math.round(percent)}%
          </span>
        )}
      </dd>
    </div>
  );
}

function money(value: number | null) {
  return value !== null && value >= 1 && value < 1000 ? '$' + value.toFixed(2) : formatUsd(value);
}

type Group = ReturnType<typeof launchGroups>[number];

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
          {row.dex || 'No DEX ID'}
        </div>
      </div>
    </div>
  );
}

function Venue({ group, expanded }: { group: Group; expanded: boolean }) {
  const count = group.rows.length;
  const [limit, setLimit] = useState(5);
  return (
    <details open={expanded} className={styles.venue}>
      <summary>
        <span className={styles.venueName}>
          {group.venue !== 'Unclassified' && <span aria-hidden="true">
            <DexLogo dexName={group.venue} dexLogo={group.logo} size={26} />
          </span>}
          {group.venue}
          <small>{count} {count === 1 ? 'pool' : 'pools'}</small>
        </span>
        <span className={styles.volume}>24h volume <strong>{money(group.volume)}</strong></span>
        <span className={styles.coverage}>{group.measured}/{count} reporting</span>
        <svg className={styles.chevron} viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="m5 8 5 5 5-5" />
        </svg>
      </summary>
      <table className={styles.pools} aria-label={group.venue + ' pools'}>
        <thead>
          <tr>
            <th scope="col">Pair / DEX</th>
            <th scope="col">Pool created</th>
            <th scope="col" aria-sort="descending">24h volume <span aria-hidden="true">↓</span></th>
            <th scope="col">Liquidity</th>
            <th scope="col">{group.category === 'Launchpads' ? 'Token graduation' : '24h vol / liquidity'}</th>
            <th scope="col">History</th>
          </tr>
        </thead>
        <tbody>{group.rows.slice(0, limit).map(row => (
          <tr key={row.address}>
            <td><Pair row={row} logo={group.logo} /></td>
            <td data-label="Pool created">
              {row.created === null ? 'N/A' : <time dateTime={new Date(row.created).toISOString()}>
                {utc(row.created).slice(0, 10)} <span>{utc(row.created).slice(11)}</span>
              </time>}
            </td>
            <td data-label="24h volume">{money(row.volume)}</td>
            <td data-label="Liquidity">{money(row.reserve)}</td>
            {group.category === 'Launchpads'
              ? <td data-label="Token graduation"><Graduation {...row} /></td>
              : <td data-label="24h vol / liquidity">{row.volume !== null && row.reserve ? (row.volume / row.reserve).toFixed(2) + '×' : 'N/A'}</td>}
            <td>{row.mint ? <a className={styles.lifecycle} href={'/analytics/lifecycle?mint=' + row.mint}>
              Lifecycle <span aria-hidden="true">→</span>
            </a> : 'N/A'}</td>
          </tr>
        ))}</tbody>
      </table>
      {count > 5 && <div className={styles.more}>
        <span>Showing {Math.min(count, limit)} of {count} pools</span>
        {limit < count && <button type="button" onClick={() => setLimit(limit + 20)}>Show more</button>}
        {limit > 5 && <button type="button" onClick={() => setLimit(5)}>Show less</button>}
      </div>}
    </details>
  );
}

export function PoolList({ groups, total, curves, mintCount }: {
  groups: Group[]; total: number; curves: number; mintCount: number;
}) {
  const reported = new Set(groups.flatMap(g => g.rows.flatMap(row =>
    row.mint && (row.completed !== null || row.graduation !== null) ? [row.mint] : [])));
  return (
    <>
    <dl className={styles.stats}>
      <div>
        <dt>Unique pools</dt>
        <dd>{total}
          <svg aria-hidden="true" viewBox="0 0 48 48" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
            {[12, 6, 0].map(y => <path key={y} transform={'translate(0 ' + y + ')'} fill="currentColor"
              fillOpacity={0.12 + y / 70} d="M4 18 24 7l20 11-20 11Z" />)}
          </svg>
        </dd>
      </div>
      <Share label="Launchpad pools" value={curves} total={total} />
      <Share label="DEX pools" value={groups.filter(g => g.category === 'DEXs').reduce((n, g) => n + g.rows.length, 0)} total={total} />
      <Share label="Mints with curve data" value={reported.size} total={mintCount} showTotal />
    </dl>
    {['Launchpads', 'DEXs', 'Other pools'].map(category => {
      const matching = groups.filter(group => group.category === category);
      return matching.length > 0 && <section key={category} className={styles.category}>
        <h2>{category} <small>{matching.length === 1 ? '1 group' : matching.length + ' groups'}</small></h2>
        {matching.map((group, index) => <Venue key={group.venue} group={group} expanded={index === 0} />)}
      </section>;
    })}
    </>
  );
}

'use client';

import { useEffect, useState } from 'react';

export default function DiscoveryBuilder() {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState('default');
  const [origin, setOrigin] = useState('');
  const [copy, setCopy] = useState('Copy code');
  useEffect(() => setOrigin(location.origin), []);
  const url = origin + '/embed/discovery?theme=' + theme;
  const code = `<iframe title="Solana token discovery" src="${url}" width="100%" height="560" loading="lazy" style="border:0"></iframe>`;
  return <details className="terminal-panel p-4" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer text-sm font-semibold">Embed discovery widget</summary>
    {open && <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <div className="min-w-0 space-y-4 text-sm">
        <p className="text-terminal-muted">Show up to five Solana tokens with the latest available score, liquidity and source.</p>
        <div className="flex gap-2">{['default', 'orange'].map(t =>
          <button key={t} className="terminal-button-secondary px-3 py-2 capitalize" aria-pressed={theme === t}
            onClick={() => { setTheme(t); setCopy('Copy code'); }}>{theme === t && '✓ '}{t}</button>)}</div>
        <textarea readOnly aria-label="Responsive embed code" className="terminal-input w-full font-mono text-xs" rows={6}
          value={code} onFocus={e => e.target.select()} />
        <button className="terminal-button-primary px-3 py-2" onClick={async () => {
          try { await navigator.clipboard.writeText(code); setCopy('Copied'); }
          catch { setCopy('Select and copy code manually'); }
        }}>{copy}</button>
      </div>
      <iframe title="Discovery preview" className="w-full" height="560" src={url} />
    </div>}
  </details>;
}

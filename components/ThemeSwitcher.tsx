'use client';

import { useEffect, useState } from 'react';

type Theme = 'standard' | 'orange';
const storageKey = 'tm-theme';

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icon) icon.href = theme === 'orange' ? '/orange-icon.svg' : '/favicon.ico';
}

export default function ThemeSwitcher() {
  const [theme, setTheme] = useState<Theme>('standard');

  useEffect(() => {
    function sync() {
      let selected: Theme = document.documentElement.dataset.theme === 'orange' ? 'orange' : 'standard';
      try {
        selected = localStorage.getItem(storageKey) === 'orange' ? 'orange' : 'standard';
      } catch { /* Storage can be disabled. */ }
      applyTheme(selected);
      setTheme(selected);
    }
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, []);

  function choose(value: Theme) {
    applyTheme(value);
    setTheme(value);
    try { localStorage.setItem(storageKey, value); } catch { /* Retain the current page selection. */ }
  }

  return (
    <div role="group" aria-label="Color theme" className="tm-themes">
      {(['standard', 'orange'] as const).map(value => {
        const label = value === 'orange' ? 'Orange' : 'Standard';
        return (
          <button key={value} type="button" title={label} aria-label={label + ' theme'}
            aria-pressed={theme === value} data-palette={value} onClick={() => choose(value)}>
            <i aria-hidden="true"/><span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

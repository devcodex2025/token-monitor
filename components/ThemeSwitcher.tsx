'use client';

import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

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

  function toggleTheme() {
    const value = document.documentElement.dataset.theme === 'orange' ? 'standard' : 'orange';
    applyTheme(value);
    setTheme(value);
    try { localStorage.setItem(storageKey, value); } catch { /* Retain the current page selection. */ }
  }

  function switchTheme() {
    if (document.startViewTransition && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      document.startViewTransition(() => flushSync(toggleTheme));
      return;
    }
    toggleTheme();
  }

  return (
    <button
      type="button"
      role="switch"
      aria-label="Orange theme"
      aria-checked={theme === 'orange'}
      title={theme === 'orange' ? 'Switch to Green theme' : 'Switch to Orange theme'}
      className="tm-theme-switch"
      onClick={switchTheme}
    >
      <span className="tm-theme-track" aria-hidden="true">
        <span className="tm-theme-scene tm-theme-green" />
        <span className="tm-theme-scene tm-theme-orange" />
        <span className="tm-theme-thumb" />
      </span>
    </button>
  );
}

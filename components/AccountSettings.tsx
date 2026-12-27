'use client';

import { useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AccountSignIn from '@/components/AccountSignIn';

type Profile = {
  id: string; provider: string; email: string | null; walletAddress: string | null;
  avatarUrl: string | null; displayName: string | null; profileName: string | null; providerDisplayName: string | null;
};
type Membership = { plan: string; until: number | null; source: string };
type View = { profile: Profile; membership: Membership };

export default function AccountSettings() {
  const { status, data: session } = useSession();
  const userId = session?.user?.id;
  const router = useRouter();
  const identity = useRef(userId);
  identity.current = userId;
  const [view, setView] = useState<View | null>(null);
  const [name, setName] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'saving' | 'saved' | 'expired' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [revision, setRevision] = useState(0);
  const saveRequest = useRef<AbortController | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    saveRequest.current?.abort();
    inFlight.current = false;
    setView(null); setName(''); setMessage(''); setState('loading');
    if (status !== 'authenticated' || !userId) return () => controller.abort();
    fetch('/api/account/profile', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (response.status === 401) { if (!controller.signal.aborted) setState('expired'); return; }
        if (!response.ok) throw new Error('Account settings are temporarily unavailable.');
        const payload: View = await response.json();
        if (controller.signal.aborted || identity.current !== userId) return;
        if (payload.profile.id !== userId) throw new Error('Account changed. Reload settings to continue.');
        setView(payload); setName(payload.profile.profileName ?? ''); setState('ready');
      })
      .catch(() => { if (!controller.signal.aborted) { setMessage('Account settings are temporarily unavailable.'); setState('error'); } });
    return () => { controller.abort(); saveRequest.current?.abort(); };
  }, [status, userId, revision]);

  async function save(displayName: string | null) {
    if (!view || view.profile.id !== userId || inFlight.current) return;
    const normalized = displayName === null ? null : displayName.trim().normalize('NFC');
    if (normalized !== null && (!/[^\p{White_Space}\u200c\u200d]/u.test(normalized) || [...normalized].length > 80)) {
      setMessage('Enter a display name of 1 to 80 characters, or reset to the provider name.'); setState('ready'); return;
    }
    const controller = new AbortController();
    saveRequest.current = controller; inFlight.current = true; setMessage(''); setState('saving');
    try {
      const response = await fetch('/api/account/profile', { method: 'PATCH', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ displayName: normalized }), signal: controller.signal });
      if (response.status === 401) { if (!controller.signal.aborted) { setView(null); setState('expired'); } return; }
      const payload = await response.json();
      if (!response.ok) throw new Error(response.status === 400 && typeof payload.error === 'string' ? payload.error : 'Could not save settings. Please try again.');
      if (controller.signal.aborted || identity.current !== userId) return;
      if (payload.profile.id !== userId) throw new Error('Account changed. Reload settings to continue.');
      setView(current => current && current.profile.id === userId ? { ...current, profile: payload.profile } : current);
      setName(payload.profile.profileName ?? ''); setState('saved'); setMessage('Display name saved.'); router.refresh();
    } catch (error) {
      if (!controller.signal.aborted && identity.current === userId) { setState('ready'); setMessage(error instanceof Error ? error.message : 'Could not save settings. Please try again.'); }
    } finally {
      if (!controller.signal.aborted && identity.current === userId) { inFlight.current = false; saveRequest.current = null; }
    }
  }

  if (status === 'unauthenticated' || state === 'expired') return <div className="space-y-4"><p className="text-sm text-terminal-secondary">{state === 'expired' ? 'Your session expired. Sign in again to manage account settings.' : 'Sign in to manage account settings.'}</p><AccountSignIn /></div>;
  if (status === 'authenticated' && !userId) return <p role="alert" className="text-sm text-terminal-secondary">Your session is missing an account ID. Sign out and sign in again to access settings.</p>;
  if (status === 'loading' || state === 'loading' || (view && view.profile.id !== userId)) return <p role="status" className="text-sm text-terminal-secondary">Loading account settings…</p>;
  if (state === 'error' || !view) return <div role="alert" className="space-y-3 text-sm text-terminal-secondary"><p>{message || 'Account settings are temporarily unavailable.'}</p><button type="button" onClick={() => setRevision(value => value + 1)} className="terminal-button-secondary px-3 py-2">Retry</button></div>;

  const { profile, membership } = view;
  const saving = state === 'saving';
  return <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(240px,340px)]">
    <section aria-labelledby="profile-heading" className="min-w-0">
      <h2 id="profile-heading" className="text-lg font-semibold text-white">Profile</h2>
      <p className="mt-1 text-sm text-terminal-secondary">Choose the name shown in your workspace.</p>
      {profile.avatarUrl && <div className="mt-4 flex items-center gap-3"><img src={profile.avatarUrl} alt="" referrerPolicy="no-referrer" className="h-10 w-10 rounded-full object-cover" /><span className="text-xs text-terminal-muted">Provider avatar</span></div>}
      <form onSubmit={event => { event.preventDefault(); void save(name); }} className="mt-5 max-w-lg space-y-3">
        <label htmlFor="display-name" className="block text-sm font-medium text-white">Display name</label>
        <input id="display-name" value={name} onChange={event => { setName(event.target.value); setMessage(''); if (state === 'saved') setState('ready'); }} disabled={saving} aria-describedby="display-name-hint" className="h-11 w-full rounded-md border border-terminal-line bg-terminal-side px-3 text-sm text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-terminal-accent disabled:opacity-60" />
        <p id="display-name-hint" className="text-xs text-terminal-muted">Up to 80 characters. Provider name: {profile.providerDisplayName || 'Not available'}</p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={saving} className="terminal-button-primary px-4 py-2 disabled:opacity-50">{saving ? 'Saving…' : 'Save display name'}</button>
          <button type="button" onClick={() => void save(null)} disabled={saving || profile.profileName === null} className="terminal-button-secondary px-4 py-2 disabled:opacity-50">Reset to provider name</button>
        </div>
        {saving && <p role="status" className="text-sm text-terminal-secondary">Saving display name.</p>}
        {message && <p role={state === 'saved' ? 'status' : 'alert'} className={`text-sm ${state === 'saved' ? 'text-terminal-link' : 'text-red-300'}`}>{message}</p>}
      </form>
      <dl className="mt-8 divide-y divide-terminal-border border-y border-terminal-border text-sm">
        {([['Sign-in method', profile.provider], ['Email', profile.email], ['Wallet address', profile.walletAddress], ['Provider name', profile.providerDisplayName]] as const).map(([label, value]) => <div key={label} className="grid gap-1 py-3 sm:grid-cols-[150px_minmax(0,1fr)]"><dt className="text-terminal-muted">{label}</dt><dd className="min-w-0 break-all text-terminal-secondary">{value || 'Not available'}</dd></div>)}
      </dl>
      <p className="mt-3 text-xs text-terminal-muted">Sign-in details and avatar are managed by your provider.</p>
    </section>
    <aside className="border-t border-terminal-border pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
      <h2 className="text-lg font-semibold text-white">Membership</h2>
      <p className="mt-3 text-sm font-semibold capitalize text-white">{membership.plan} plan</p>
      {membership.until && <p className="mt-1 text-sm text-terminal-secondary">Active until {new Date(membership.until).toLocaleDateString('en-GB', { timeZone: 'UTC' })}</p>}
      {membership.source === 'grant' && <p className="mt-1 text-sm text-terminal-secondary">Administrator access</p>}
      <Link href="/pricing" className="mt-4 inline-flex text-sm text-terminal-link hover:underline">View plans</Link>
    </aside>
  </div>;
}

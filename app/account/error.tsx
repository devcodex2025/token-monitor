'use client';

import DashboardShell from '@/components/DashboardShell';

export default function AccountError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <DashboardShell title="Account"><main className="mx-auto min-h-screen max-w-[1100px] p-4 sm:p-6"><div role="alert" className="space-y-3 border border-terminal-border bg-terminal-panel p-5"><h1 className="text-xl font-semibold text-white">Account unavailable</h1><p className="text-sm text-terminal-secondary">Your account details could not be loaded. Please try again.</p><button type="button" onClick={reset} className="terminal-button-secondary px-3 py-2">Retry</button></div></main></DashboardShell>;
}

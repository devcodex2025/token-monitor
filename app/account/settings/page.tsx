import Link from 'next/link';
import DashboardShell from '@/components/DashboardShell';
import AccountSettings from '@/components/AccountSettings';

export default function Page() {
  return <DashboardShell title="Account settings"><main className="mx-auto min-h-screen max-w-[1100px] space-y-6 p-4 sm:p-6 xl:p-8">
    <header className="border-b border-terminal-border pb-5"><Link href="/account" className="text-sm text-terminal-link hover:underline">My dashboard</Link><h1 className="mt-3 text-2xl font-bold text-white">Account settings</h1><p className="mt-1 text-sm text-terminal-secondary">Profile and membership details</p></header>
    <AccountSettings />
  </main></DashboardShell>;
}

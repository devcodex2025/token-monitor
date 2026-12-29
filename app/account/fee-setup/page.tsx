import Link from 'next/link';
import DashboardShell from '@/components/DashboardShell';
import FeeAccountSetup from '@/components/FeeAccountSetup';

export default function Page() {
  return <DashboardShell title="Fee account setup"><main className="tm-page">
    <Link href="/account/settings">Account settings</Link>
    <h1>Fee account setup</h1>
    <FeeAccountSetup />
  </main></DashboardShell>;
}

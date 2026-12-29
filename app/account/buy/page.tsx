import Link from 'next/link';
import { notFound } from 'next/navigation';
import DashboardShell from '@/components/DashboardShell';
import SavedPortfolioPicker, { WalletControl } from '@/components/SavedPortfolioBuy';

export const metadata = { title: 'Buy portfolio | Token Monitor' };

export default async function BuyPage({searchParams}: {searchParams: Promise<{portfolio?:string}>}) {
  const {portfolio} = await searchParams;
  if (portfolio !== 'stocks' && portfolio !== 'crypto') notFound();
  return <DashboardShell title="My Dashboard">
    <main className="account-order">
      <Link href="/account">← My Dashboard</Link>
      <h1>Buy in One Click</h1>
      <p>Set one budget for up to 50 holdings. Review and approve each transaction in your wallet.</p>
      <section aria-label="Portfolio order">
        <header><h2>{portfolio==='crypto'?'Crypto':'Stock'} Demo Portfolio</h2><span>Mainnet</span></header>
        <WalletControl/>
        <SavedPortfolioPicker accountType={portfolio}/>
      </section>
      <Link href={'/portfolios/'+portfolio}>View demo holdings →</Link>
    </main>
  </DashboardShell>;
}

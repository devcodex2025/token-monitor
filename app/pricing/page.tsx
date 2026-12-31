import { pageMetadata } from '@/lib/search';
import SearchGraph from '@/components/SearchGraph';
import DashboardShell from '@/components/DashboardShell';
import PlanCheckout from '@/components/PlanCheckout';
export const metadata = pageMetadata('/pricing');

export default function Pricing() {
  return (
    <>
      <SearchGraph path="/pricing" />
      <DashboardShell title="Plans">
        <main className="tm-page tm-pricing">
          <header>
            <h1>Plans and pricing</h1>
            <p>Keep your demo holdings, cash balance, trade history and watchlists when you change plans.</p>
          </header>
          <PlanCheckout />
          <details>
            <summary>How do upgrades and renewals work?</summary>
            <p>
              Renewing adds 30 or 365 days to your current expiry date. Premium starts as soon as
              your upgrade payment is verified. We deduct the value of the Standard time covered by
              Premium, using the rate for each paid Standard period. Any Standard time beyond that
              remains available when Premium ends.
            </p>
          </details>
          <details>
            <summary>How is the $TMR amount calculated?</summary>
            <p>
              We check Jupiter routes in both directions and size your payment against the minimum quoted
              USDC proceeds. You see the exact $TMR amount before signing. Swap fees and Solana network
              fees are separate.
            </p>
          </details>
          <details>
            <summary>What happens when my plan expires?</summary>
            <p>
              Your account returns to Free when all paid periods end. Existing holdings and lists stay visible. If you exceed a
              limit you can sell, close or remove items before adding new ones.
            </p>
          </details>
        </main>
      </DashboardShell>
    </>
  );
}

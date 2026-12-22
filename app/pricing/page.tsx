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
        <main className="tm-page">
          <a href="/">← Token Monitor</a>
          <h1>Plans and pricing</h1>
          <p>
            Start free. Paid plans last 30 or 365 days and never renew automatically. Prices are indexed
            to USDC. Pay only in $TMR. Network and swap fees are separate.
          </p>
          <PlanCheckout />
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
              Your account returns to Free. Existing holdings and lists stay visible. If you exceed a
              limit you can sell, close or remove items before adding new ones.
            </p>
          </details>
        </main>
      </DashboardShell>
    </>
  );
}

import { pageMetadata } from '@/lib/search';
import SearchGraph from '@/components/SearchGraph';
import DashboardShell from '@/components/DashboardShell';
import AssetSwapCard from '@/components/AssetSwapCard';
import MintCopy from '@/components/MintCopy';
import { TMR, USDC, bags, swapUrl } from '@/lib/plans';
export const metadata = pageMetadata('/tmr');

export default function Token() {
  return (
    <>
      <SearchGraph path="/tmr" />
      <DashboardShell title="Token">
        <main className="tm-page">
          <a href="/">← Token Monitor</a>
          <section className="tm-card tm-highlight">
            <span className="tm-symbol" aria-hidden="true" />
            <h1>Token Monitor · $TMR</h1>
            <p>
              $TMR is the Solana token used to pay for Standard and Premium. A plan gives you larger
              watchlists and more open demo positions for 30 or 365 days.
            </p>
            <a className="tm-action" href="/pricing">
              Compare plans →
            </a>
          </section>
          <section className="tm-card">
            <h2>Solana mint address</h2>
            <code>{TMR}</code>
            <div className="tm-links">
              <MintCopy />
              <a href={'https://solscan.io/token/' + TMR} target="_blank" rel="noreferrer">
                Verify on Solscan ↗
              </a>
              <a href={'/tokens/' + TMR}>Market data →</a>
            </div>
          </section>
          <AssetSwapCard mint={TMR} symbol="TMR" name="Token Monitor" assetType="token" />
          <section className="tm-card">
            <h2>Get $TMR</h2>
            <p>
              Check the mint and the minimum tokens received before you approve a swap. Liquidity can be
              limited. Keep SOL for network fees.
            </p>
            <div className="tm-links">
              <a className="tm-action" href={bags} target="_blank" rel="noreferrer">
                Buy on Bags ↗
              </a>
              <a href={swapUrl()} target="_blank" rel="noreferrer">
                SOL → $TMR on Jupiter ↗
              </a>
              <a href={swapUrl(USDC)} target="_blank" rel="noreferrer">
                USDC → $TMR on Jupiter ↗
              </a>
            </div>
            <p>
              Return to Plans to pay. Holding $TMR or sending it outside checkout does not activate a
              subscription.
            </p>
          </section>
        </main>
      </DashboardShell>
    </>
  );
}

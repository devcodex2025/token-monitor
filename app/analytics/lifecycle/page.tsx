import { AnalyticsView, DataIssue } from '@/components/AnalyticsView';
import { canonicalMintAddress } from '@/lib/portfolioQuotes';
import Lifecycle from './Lifecycle';

export const metadata = { title: 'Token lifecycle | Token Monitor', robots: { index: false, follow: true } };

export default async function Page({ searchParams: query }: { searchParams: Promise<{ mint?: string; period?: string }> }) {
  const searchParams = await query;
  const defaultMint = 'So11111111111111111111111111111111111111112';
  const mint = typeof searchParams.mint === 'string' ? searchParams.mint.trim() :
    searchParams.mint === undefined ? defaultMint : '';
  const period = searchParams.period ?? '24h';
  const valid = mint.length <= 44 && canonicalMintAddress(mint);
  return (
    <AnalyticsView title="Token lifecycle" description="Track price and volume across closed trading intervals. Compare the primary pool with token prices saved by this workspace."
      controls={
        <form className="flex flex-wrap items-end gap-3 text-sm">
          <label className="min-w-0 basis-full sm:flex-1">Solana mint {mint === defaultMint && '· Wrapped SOL'}
            <input name="mint" required maxLength={44} defaultValue={mint.slice(0, 44)} className="terminal-input mt-1.5 w-full font-mono" />
          </label>
          <label>Window
            <select name="period" className="terminal-input mt-1.5 block" defaultValue={period}>
              <option value="24h">24 hours</option><option value="7d">7 days</option><option value="30d">30 days</option>
            </select>
          </label>
          <button className="terminal-button-primary">Analyze</button>
        </form>
      }>
      {!valid ? <DataIssue>Enter a valid Solana mint address.</DataIssue> :
        period === '24h' || period === '7d' || period === '30d' ?
          <Lifecycle mint={mint} period={period} /> : <DataIssue>Choose a supported window.</DataIssue>}
    </AnalyticsView>
  );
}

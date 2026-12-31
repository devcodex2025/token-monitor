import { PoolExplorer, type ExplorerProps } from '../launchpads/PoolExplorer';

export const metadata = { title: 'Solana liquidity pools | Token Monitor', robots: { index: false, follow: true } };

export default function Page(props: ExplorerProps) {
  return <PoolExplorer {...props} kind="liquidity" />;
}

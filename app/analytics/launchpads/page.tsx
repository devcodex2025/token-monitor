import { PoolExplorer, type ExplorerProps } from './PoolExplorer';

export const metadata = { title: 'Solana launchpads | Token Monitor', robots: { index: false, follow: true } };

export default function Page(props: ExplorerProps) {
  return <PoolExplorer {...props} kind="launchpads" />;
}

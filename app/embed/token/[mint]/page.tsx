import TokenWidget from './TokenWidget';

export default async function TokenWidgetPage({ params }: { params: Promise<{ mint: string }> }) {
  return <TokenWidget params={await params} />;
}

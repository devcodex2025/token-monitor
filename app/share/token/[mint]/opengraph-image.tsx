import { ImageResponse } from 'next/og';
import { getTokenShareData } from '@/lib/tokenShare';

export const runtime = 'nodejs';
export const alt = 'Token Monitor public Solana token research snapshot';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

function formatUsd(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return 'Unavailable';
  }
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(2)}K`;
  return `$${value.toFixed(6)}`;
}

export default async function OpenGraphImage({
  params,
}: {
  params: { mint: string };
}) {
  const result = await getTokenShareData(params.mint);
  const token = result.token;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#070b12',
          color: '#e5eaf3',
          padding: '56px',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ color: '#59a7ff', fontSize: 24, letterSpacing: 4 }}>
            TOKEN MONITOR · SOLANA
          </div>
          <div style={{ color: '#ffffff', fontSize: 54, fontWeight: 700 }}>
            {token ? `${token.symbol} · ${token.name}` : 'Token Research Snapshot'}
          </div>
          <div style={{ color: '#8290a4', fontSize: 20 }}>{params.mint}</div>
          {result.error && (
            <div style={{ color: '#f09aa6', fontSize: 24 }}>{result.error}</div>
          )}
        </div>
        {token && (
          <div style={{ display: 'flex', gap: 48, fontSize: 24 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ color: '#8290a4' }}>PRICE</span>
              <span>{formatUsd(token.priceUsd)}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ color: '#8290a4' }}>LIQUIDITY</span>
              <span>{formatUsd(token.totalReserveInUsd)}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ color: '#8290a4' }}>24H VOLUME</span>
              <span>{formatUsd(token.volume24hUsd)}</span>
            </div>
          </div>
        )}
        <div style={{ color: '#718096', fontSize: 18 }}>
          Current provider snapshot · Market &amp; Onchain Data powered by CoinGecko API
        </div>
      </div>
    ),
    size
  );
}

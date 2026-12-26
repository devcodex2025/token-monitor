import { formatUsd, snapshotTimes } from '@/lib/tokenDisplay';
import { ImageResponse } from 'next/og';
import { getTokenShareData } from '@/lib/tokenShare';

export const runtime = 'nodejs';
export const alt = 'Token Monitor public Solana token research snapshot';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ mint: string }>;
}) {
  const { mint } = await params;
  const result = await getTokenShareData(mint);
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
          background: '#0b0b0d',
          color: '#e5eaf3',
          padding: '56px',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ color: '#ff883c', fontSize: 24, letterSpacing: 4 }}>
            TOKEN MONITOR · SOLANA
          </div>
          <div style={{ color: '#ffffff', fontSize: 54, fontWeight: 700 }}>
            {token ? `${token.symbol} · ${token.name}` : 'Token Research Snapshot'}
          </div>
          <div style={{ color: '#8290a4', fontSize: 20 }}>{mint}</div>
          {result.error && (
            <div style={{ color: '#f09aa6', fontSize: 24 }}>{result.error}</div>
          )}
        </div>
        {token && (
          <div style={{ display: 'flex', gap: 48, fontSize: 24 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ color: '#8290a4' }}>PRICE</span>
              <span>{formatUsd(token.priceUsd, token.availability.price)}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ color: '#8290a4' }}>LIQUIDITY</span>
              <span>{formatUsd(token.totalReserveInUsd, token.availability.reserve)}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ color: '#8290a4' }}>24H VOLUME</span>
              <span>{formatUsd(token.volume24hUsd, token.availability.volume24h)}</span>
            </div>
          </div>
        )}
        <div style={{ color: '#aaa8ac', fontSize: 18 }}>
          {result.meta ? result.meta.source + ' · ' + snapshotTimes(result.meta) : 'Data unavailable'}
        </div>
      </div>
    ),
    size
  );
}

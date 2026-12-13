import { ImageResponse } from 'next/og';
export const dynamic = 'force-static';

export function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: 84,
          width: '100%',
          height: '100%',
          background: 'linear-gradient(115deg, #0a0e14, #103a36)',
          color: '#edf2fa',
        }}
      >
        <div style={{ fontSize: 30, letterSpacing: 6, color: '#65eec6' }}>SOLANA MARKET TOOLS</div>
        <div style={{ display: 'flex', fontSize: 124, letterSpacing: -7, marginTop: 26 }}>
          Token<span style={{ color: '#53e5ba' }}>Monitor</span>
        </div>
        <div style={{ fontSize: 44, marginTop: 30 }}>
          Track trades. Discover pools. Compare liquidity.
        </div>
        <div style={{ height: 6, width: 184, background: '#ff883c', marginTop: 60 }} />
      </div>
    ),
    { width: 1200, height: 630 },
  );
}

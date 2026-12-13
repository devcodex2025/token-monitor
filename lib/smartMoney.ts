import { PublicKey } from '@solana/web3.js';

export type SmartMoneyPeriod = '24h' | '7d' | '30d' | '90d';

export interface SmartMoneyCandidate {
  name: string;
  csvName: string;
  address: string;
  twitterUrl: string;
  kolscanLabel: string;
}

export interface VerifiedSmartMoneyWallet extends SmartMoneyCandidate {
  avatarUrl: string;
  kolscanUrl: string;
  subglowUrl: string;
  solscanUrl: string;
  verificationStatus: 'public-label-identity-unverified';
  verificationSource: string;
  verifiedAt: number;
  rpcSource: string;
}

export interface SubglowPeriodMetric {
  realizedPnlSol: number | null;
  realizedPnlUsd: number | null;
  trades: number | null;
}

export interface SubglowMetrics {
  periods: Record<SmartMoneyPeriod, SubglowPeriodMetric>;
  winRate: number | null;
  wins: number | null;
  losses: number | null;
}

export const SMART_MONEY_CANDIDATES: SmartMoneyCandidate[] = [
  { name: 'Killua', csvName: 'Killua', address: '95TWoKkvv2z85EXBzd2z6NwbxH2f54AvwuCA9x3NoKep', twitterUrl: 'https://x.com/cryptokillua99', kolscanLabel: 'Killua' },
  { name: 'ban', csvName: 'ban', address: 'EqiFgyNw6kgrmYstWyrP8VjKhka7XEmKTZzHSmwpr1Zb', twitterUrl: 'https://x.com/Ban_Val', kolscanLabel: 'ban' },
  { name: 'decu', csvName: 'decu', address: '4vw54BmAogeRV3vPKWyFet5yf8DTLcREzdSzx4rw9Ud9', twitterUrl: 'https://x.com/notdecu', kolscanLabel: 'decu' },
  { name: 'trunoest', csvName: 'trunoest', address: 'ardinRsN1mNYVeoJWTBsWeYeXvuR9UUDGMsCDKpb6AT', twitterUrl: 'https://x.com/trunoest', kolscanLabel: 'trunoest' },
  { name: 'Wugi', csvName: 'Wugi', address: '862TYSvRYoiHAK3F3WwTRYAfuGiQaGdxedN9AGvRGWo2', twitterUrl: 'https://x.com/xWugi_wara', kolscanLabel: 'Wugi' },
  { name: 'West', csvName: 'West', address: 'JDd3hy3gQn2V982mi1zqhNqUw1GfV2UL6g76STojCJPN', twitterUrl: 'https://x.com/ratwizardx', kolscanLabel: 'West' },
  { name: 'Hermes', csvName: 'Hermes', address: '5dzH7gh5FjtrxUwtfBufJyTBA4fyCUGheZsdYQsE9vag', twitterUrl: 'https://x.com/coinsolmaxi', kolscanLabel: 'Hermes' },
  { name: 'Schoen', csvName: 'Schoen', address: '5hAgYC8TJCcEZV7LTXAzkTrm7YL29YXyQQJPCNrG84zM', twitterUrl: 'https://x.com/Schoen_xyz', kolscanLabel: 'Schoen' },
  { name: 'gr3g', csvName: 'gr3g', address: 'J23qr98GjGJJqKq9CBEnyRhHbmkaVxtTJNNxKu597wsA', twitterUrl: 'https://x.com/gr3gor14n', kolscanLabel: 'gr3g' },
  { name: 'Megga', csvName: 'Megga', address: 'H31vEBxSJk1nQdUN11qZgZyhScyShhscKhvhZZU3dQoU', twitterUrl: 'https://x.com/Megga', kolscanLabel: 'Megga' },
  { name: 'Sheep', csvName: 'Sheep', address: '78N177fzNJpp8pG49xDv1efYcTMSzo9tPTKEA9mAVkh2', twitterUrl: 'https://x.com/imsheepsol', kolscanLabel: 'Sheep' },
  { name: 'The Doc', csvName: 'The Doc', address: 'DYAn4XpAkN5mhiXkRB7dGq4Jadnx6XYgu8L5b3WGhbrt', twitterUrl: 'https://x.com/KayTheDoc', kolscanLabel: 'The Doc' },
  { name: 'Meechie', csvName: 'Meechie', address: '9iaawVBEsFG35PSwd4PahwT8fYNQe9XYuRdWm872dUqY', twitterUrl: 'https://x.com/973Meech', kolscanLabel: 'Meechie' },
  { name: 'clukz', csvName: 'clukz', address: 'G6fUXjMKPJzCY1rveAE6Qm7wy5U3vZgKDJmN1VPAdiZC', twitterUrl: 'https://x.com/clukzSOL', kolscanLabel: 'clukz' },
  { name: 'Shawty', csvName: 'Shawty', address: '387FRwow6MKDhSwuMULhKjqeXuxoBY4BbbaSntdk9LaH', twitterUrl: 'https://x.com/sh4vwty', kolscanLabel: 'Shawty' },
  { name: 'Ethan Prosper', csvName: 'Ethan Prosper', address: 'sAdNbe1cKNMDqDsa4npB3TfL62T14uAo2MsUQfLvzLT', twitterUrl: 'https://x.com/pr6spr', kolscanLabel: 'Ethan Prosper' },
  { name: 'Gake', csvName: 'Gake', address: 'DNfuF1L62WWyW3pNakVkyGGFzVVhj4Yr52jSmdTyeBHm', twitterUrl: 'https://x.com/Ga__ke', kolscanLabel: 'Gake' },
  { name: "Unipcs (aka 'Bonk Guy')", csvName: 'Bonk Guy', address: '5M8ACGKEXG1ojKDTMH3sMqhTihTgHYMSsZc6W8i7QW3Y', twitterUrl: 'https://x.com/theunipcs', kolscanLabel: "Unipcs (aka 'Bonk Guy')" },
  { name: 'xander', csvName: 'xander', address: 'B3wagQZiZU2hKa5pUCj6rrdhWsX3Q6WfTTnki9PjwzMh', twitterUrl: 'https://x.com/xandereef', kolscanLabel: 'xander' },
  { name: 'Limfork.eth', csvName: 'Limfork.eth', address: 'BQVz7fQ1WsQmSTMY3umdPEPPTm1sdcBcX9sP7o6kPRmB', twitterUrl: 'https://x.com/Limfork', kolscanLabel: 'Limfork.eth' },
];

export const SMART_MONEY_PERIODS: Record<SmartMoneyPeriod, number> = {
  '24h': 24 * 60 * 60,
  '7d': 7 * 24 * 60 * 60,
  '30d': 30 * 24 * 60 * 60,
  '90d': 90 * 24 * 60 * 60,
};

export function canonicalSolanaAddress(address: string): string | null {
  try {
    const publicKey = new PublicKey(address);
    const canonical = publicKey.toBase58();
    return canonical === address ? canonical : null;
  } catch {
    return null;
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function profileConfirmsCandidate(
  html: string,
  candidate: SmartMoneyCandidate
): boolean {
  const text = stripHtml(html);
  const handle = candidate.twitterUrl.split('/').pop();
  if (!handle) return false;
  const attribution = new RegExp(
    `Kolscan lists this wallet as\\s+${escapeRegExp(candidate.kolscanLabel)}\\s+\\(@${escapeRegExp(handle)}\\s+on X\\)`,
    'i'
  );

  return (
    text.includes(candidate.address) &&
    attribution.test(text) &&
    html.toLowerCase().includes(`href="${candidate.twitterUrl.toLowerCase()}"`)
  );
}

export function parseSubglowProfileMetrics(html: string): SubglowMetrics {
  const text = stripHtml(html);
  const emptyPeriod = (): SubglowPeriodMetric => ({
    realizedPnlSol: null,
    realizedPnlUsd: null,
    trades: null,
  });
  const periods: Record<SmartMoneyPeriod, SubglowPeriodMetric> = {
    '24h': emptyPeriod(),
    '7d': emptyPeriod(),
    '30d': emptyPeriod(),
    '90d': emptyPeriod(),
  };
  const labels: Array<[SmartMoneyPeriod, string]> = [
    ['24h', '24-hour'],
    ['7d', '7-day'],
    ['30d', '30-day'],
  ];

  for (const [period, label] of labels) {
    const start = text.indexOf(`${label} ·`);
    if (start < 0) continue;
    const end = text.indexOf(' trades', start);
    if (end < 0) continue;
    const section = text.slice(start, end + ' trades'.length);
    const sol = section.match(/([+-]?\s*[\d,]+(?:\.\d+)?)\s*SOL/i)?.[1];
    const usd = section.match(/([+-]?\s*\$[\d,]+(?:\.\d+)?)/)?.[1];
    const trades = section.match(/([\d,]+)\s*trades?/i)?.[1];
    periods[period] = {
      realizedPnlSol: sol ? Number(sol.replace(/[,\s]/g, '')) : null,
      realizedPnlUsd: usd ? Number(usd.replace(/[$,\s]/g, '')) : null,
      trades: trades ? Number(trades.replace(/,/g, '')) : null,
    };
  }

  return { periods, winRate: null, wins: null, losses: null };
}

export function parseSubglowLeaderboardMetrics(
  html: string,
  address: string
): Pick<SubglowMetrics, 'winRate' | 'wins' | 'losses'> {
  const rows = html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
  const row = rows.find((item) => item.includes(address));
  if (!row) return { winRate: null, wins: null, losses: null };

  const cells = Array.from(
    row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi),
    (match) => stripHtml(match[1])
  );
  const winLoss = cells[4]?.match(/([\d,]+)\s*\/\s*([\d,]+)/);
  const winRate = cells[5]?.match(/([\d.]+)\s*%/);
  return {
    winRate: winRate ? Number(winRate[1]) : null,
    wins: winLoss ? Number(winLoss[1].replace(/,/g, '')) : null,
    losses: winLoss ? Number(winLoss[2].replace(/,/g, '')) : null,
  };
}

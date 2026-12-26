import { NextRequest, NextResponse } from 'next/server';
import { getHeliusApiKeyFromRequest } from '@/lib/heliusKey';
import {
  parseSubglowLeaderboardMetrics,
  parseSubglowProfileMetrics,
  profileConfirmsCandidate,
} from '@/lib/smartMoney';
import { getSmartMoneyDirectory } from '@/lib/smartMoneyVerification';

export const dynamic = 'force-dynamic';

let leaderboardCache: {
  html: string;
  fetchedAt: number;
} | null = null;
const LEADERBOARD_CACHE_TTL_MS = 10 * 60 * 1000;

async function getLeaderboardHtml(): Promise<string> {
  if (leaderboardCache && Date.now() - leaderboardCache.fetchedAt < LEADERBOARD_CACHE_TTL_MS) {
    return leaderboardCache.html;
  }
  const response = await fetch('https://subglow.io/solana-smart-money-tracker', {
    headers: { accept: 'text/html' },
    cache: 'no-store',
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error(`Subglow leaderboard returned HTTP ${response.status}`);
  const html = await response.text();
  leaderboardCache = { html, fetchedAt: Date.now() };
  return html;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ address: string }> }
) {
  const { address } = await params;
  try {
    const verified = await getSmartMoneyDirectory(getHeliusApiKeyFromRequest(request));
    const wallet = verified.wallets.find((candidate) => candidate.address === address);
    if (!wallet) {
      return NextResponse.json(
        { error: 'Wallet is not in the currently verified public-label seed list' },
        { status: 404 }
      );
    }

    const leaderboard = getLeaderboardHtml().catch(() => null);
    const profileResponse = await fetch(wallet.subglowUrl, {
      headers: { accept: 'text/html' },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(5_000),
    });
    if (!profileResponse.ok) {
      throw new Error(`Subglow profile returned HTTP ${profileResponse.status}`);
    }
    const profileHtml = await profileResponse.text();
    if (!profileConfirmsCandidate(profileHtml, wallet)) {
      return NextResponse.json(
        { error: 'Subglow no longer confirms this wallet-to-profile association' },
        { status: 502 }
      );
    }
    const profileMetrics = parseSubglowProfileMetrics(profileHtml);

    let leaderboardMetrics = {
      winRate: null as number | null,
      wins: null as number | null,
      losses: null as number | null,
    };
    try {
      const html = await leaderboard;
      if (html) leaderboardMetrics = parseSubglowLeaderboardMetrics(html, wallet.address);
    } catch (error) {
      console.warn(
        'Subglow leaderboard metrics unavailable:',
        error instanceof Error ? error.message : 'Unknown source error'
      );
    }

    return NextResponse.json({
      walletAddress: wallet.address,
      periods: profileMetrics.periods,
      ...leaderboardMetrics,
      source: 'Subglow public profile; PnL figures are Kolscan-reported',
      lastUpdated: Date.now(),
    });
  } catch (error) {
    console.error(
      'Smart Money metrics request failed:',
      error instanceof Error ? error.message : 'Unknown metrics error'
    );
    return NextResponse.json(
      {
        error: error instanceof Error
          ? error.message
          : 'Unable to retrieve source-reported wallet metrics',
      },
      { status: 502 }
    );
  }
}

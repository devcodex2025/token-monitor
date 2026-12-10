import assert from 'node:assert/strict';
import {
  canonicalSolanaAddress,
  parseSubglowLeaderboardMetrics,
  parseSubglowProfileMetrics,
  profileConfirmsCandidate,
} from '../lib/smartMoney';
import type { SmartMoneyCandidate } from '../lib/smartMoney';

const candidate: SmartMoneyCandidate = {
  name: 'decu',
  csvName: 'decu',
  address: '4vw54BmAogeRV3vPKWyFet5yf8DTLcREzdSzx4rw9Ud9',
  twitterUrl: 'https://x.com/notdecu',
  kolscanLabel: 'decu',
};

assert.equal(canonicalSolanaAddress(candidate.address), candidate.address);
assert.equal(canonicalSolanaAddress('not-a-solana-address'), null);

const confirmedProfile = `
  <p>Kolscan lists this wallet as decu (@notdecu on X). That name is self-published.</p>
  <p>${candidate.address}</p>
  <a href="${candidate.twitterUrl}">@notdecu</a>
  <p>24-hour · #8 +102.42 SOL +$6,147 · 3 trades</p>
  <p>7-day · #31 +45.28 SOL +$2,799 · 14 trades</p>
  <p>30-day · #46 +89.37 SOL +$5,447 · 116 trades</p>
`;
assert.equal(profileConfirmsCandidate(confirmedProfile, candidate), true);
assert.equal(
  profileConfirmsCandidate(confirmedProfile.replaceAll('@notdecu', '@other'), candidate),
  false
);
assert.equal(
  profileConfirmsCandidate(confirmedProfile.replace('as decu (@notdecu on X)', 'as other (@notdecu on X)'), candidate),
  false
);

const metrics = parseSubglowProfileMetrics(confirmedProfile);
assert.deepEqual(metrics.periods['24h'], {
  realizedPnlSol: 102.42,
  realizedPnlUsd: 6147,
  trades: 3,
});
assert.equal(metrics.periods['7d'].trades, 14);
assert.equal(metrics.periods['30d'].realizedPnlSol, 89.37);
assert.deepEqual(metrics.periods['90d'], {
  realizedPnlSol: null,
  realizedPnlUsd: null,
  trades: null,
});

const leaderboard = `
  <table><tbody><tr>
    <td>8</td>
    <td><a href="/trader/${candidate.address}"><img src="/profiles/${candidate.address}.png"/>decu</a></td>
    <td>+1551.91</td>
    <td>+$93,146</td>
    <td>1,653 / 1,624</td>
    <td>50%</td>
    <td>Copy</td>
  </tr></tbody></table>
`;
assert.deepEqual(
  parseSubglowLeaderboardMetrics(leaderboard, candidate.address),
  { winRate: 50, wins: 1653, losses: 1624 }
);
assert.deepEqual(
  parseSubglowLeaderboardMetrics('<table></table>', candidate.address),
  { winRate: null, wins: null, losses: null }
);

console.log('Smart Money verification and source-metric checks passed.');

import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PortfolioSummary from '../components/PortfolioSummary';

const render = (values: string[]) => renderToStaticMarkup(createElement(PortfolioSummary, {
  initialCapitalCents: '10000',
  cashBalanceCents: '10000',
  positions: [],
  portfolioType: 'crypto',
  snapshots: values.map((value, index) => ({
    portfolioValueCents: value,
    positionsValueCents: '0',
    cashBalanceCents: value,
    observedAt: 1700000000000 - index * 3600000,
  })),
}));

const empty = render([]);
assert.match(empty, /At least two saved valuations/);
assert.match(empty, /Cash &amp; positions/);
assert.match(empty, /Holdings allocation/);
for (const [value, expected] of [['11200', '+$12.00'], ['9500', '-$5.00']]) {
  const html = render([value, '10000']);
  assert.ok(html.includes(expected));
  assert.doesNotMatch(html, /At least two saved valuations/);
  for (const range of ['24h', '7d', 'All']) assert.ok(html.includes('>' + range + '<'));
}
console.log('Account allocation and P&L rendering passed');

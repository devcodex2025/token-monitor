import {
  DEFAULT_MAX_LIQUIDITY_USD,
  DEFAULT_MIN_LIQUIDITY_USD,
  getAccumulationRadarData,
} from './lib/accumulationRadar';

function usage(): string {
  return [
    'Usage:',
    '  npm run analytics -- discovery --json [--refresh] [--min-liquidity USD] [--max-liquidity USD]',
    '',
    'Prints real Solana new/trending pool candidates as JSON.',
  ].join('\n');
}

function parsePositiveNumber(value: string, option: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${option} must be a positive finite number.`);
  }
  return parsed;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  if (args[0] !== 'discovery') {
    throw new Error(`Unknown analytics command: ${args[0]}\n\n${usage()}`);
  }

  let json = false;
  let refresh = false;
  let minLiquidityUsd = DEFAULT_MIN_LIQUIDITY_USD;
  let maxLiquidityUsd = DEFAULT_MAX_LIQUIDITY_USD;

  for (let index = 1; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--json') {
      json = true;
    } else if (arg === '--refresh') {
      refresh = true;
    } else if (arg === '--min-liquidity' || arg === '--max-liquidity') {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} requires a numeric value.`);
      }
      index += 1;
      const parsed = parsePositiveNumber(value, arg);
      if (arg === '--min-liquidity') minLiquidityUsd = parsed;
      else maxLiquidityUsd = parsed;
    } else {
      throw new Error(`Unknown option: ${arg}\n\n${usage()}`);
    }
  }

  if (!json) {
    throw new Error('The discovery command requires --json for machine-readable output.');
  }
  if (maxLiquidityUsd <= minLiquidityUsd) {
    throw new Error('--max-liquidity must be greater than --min-liquidity.');
  }

  const result = await getAccumulationRadarData({
    minLiquidityUsd,
    maxLiquidityUsd,
    bypassCache: refresh,
  });
  process.stdout.write(
    `${JSON.stringify(
      {
        apiVersion: '1',
        data: {
          signals: result.signals,
          candidates: result.candidates,
        },
        meta: result.meta,
      },
      null,
      2
    )}\n`
  );
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Analytics discovery command failed.'
  );
  process.exitCode = 1;
});

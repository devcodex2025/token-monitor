import { safeErrorDetails } from '@/lib/safeError';

const globalForWorkers = globalThis as unknown as {
  __demoPortfolioOrderWorkerStarted?: boolean;
  __priceAlertWorkerStarted?: boolean;
  __marketWarmupWorkerStarted?: boolean;
  __signalWorkerStarted?: boolean;
};

function intervalSeconds(raw: string | undefined, fallback: number, minimum: number, maximum: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.max(minimum, Math.min(maximum, parsed)) : fallback;
}

async function warmPublicCaches() {
  // The public GeckoTerminal quota is shared by all visitors on this instance.
  // Do not spend it on speculative radar and full-directory scans at cold start.
  const { resolveCoinGeckoConfig } = await import('@/lib/coingecko');
  if (resolveCoinGeckoConfig().dataSource === 'geckoterminal-public') return;
  const [{ marketOverview }, { getAccumulationRadarData }, { discoverTokenizedStocks }] = await Promise.all([
    import('@/lib/coingecko'),
    import('@/lib/accumulationRadar'),
    import('@/lib/tokenizedStocks'),
  ]);
  await Promise.allSettled([
    marketOverview(),
    getAccumulationRadarData(),
    discoverTokenizedStocks(),
  ]);
}

export function startWorkers() {
  if (process.env.DATABASE_URL && !globalForWorkers.__signalWorkerStarted && process.env.NODE_ENV !== 'test') {
    globalForWorkers.__signalWorkerStarted = true;
    let running = false;
    const capture = async () => {
      if (running) return;
      running = true;
      try {
        const { captureDueSnapshots } = await import('@/lib/signalWorker');
        await captureDueSnapshots();
      } catch (error) { console.warn('Signal snapshots unavailable', safeErrorDetails(error)); }
      finally { running = false; }
    };
    setTimeout(capture, 5000).unref();
    setInterval(capture, 3 * 60_000).unref();
  }
  if (!globalForWorkers.__marketWarmupWorkerStarted && process.env.NODE_ENV !== 'test') {
    globalForWorkers.__marketWarmupWorkerStarted = true;
    let warming = false;
    const runWarmup = async () => {
      if (warming) return;
      warming = true;
      try { await warmPublicCaches(); }
      catch (error) { console.warn('Cache warmup failed:', safeErrorDetails(error)); }
      finally { warming = false; }
    };
    const initial = setTimeout(() => { void runWarmup(); }, 1500);
    initial.unref();
    const timer = setInterval(() => { void runWarmup(); }, 3.5 * 60 * 1000);
    timer.unref();
  }
  if (process.env.DEMO_ORDER_WORKER_ENABLED === '1' && !globalForWorkers.__demoPortfolioOrderWorkerStarted) {
    globalForWorkers.__demoPortfolioOrderWorkerStarted = true;
    let running = false;
    const timer = setInterval(async () => {
      if (running) return; running = true;
      try { const { processPendingPortfolioOrders } = await import('@/lib/portfolioOrderProcessor'); await processPendingPortfolioOrders(); }
      catch (error) { console.error('Demo portfolio order worker failed:', safeErrorDetails(error)); }
      finally { running = false; }
    }, intervalSeconds(process.env.DEMO_ORDER_PROCESS_INTERVAL_SECONDS, 30, 15, 300) * 1000);
    timer.unref();
  }
  if (!globalForWorkers.__priceAlertWorkerStarted) {
    globalForWorkers.__priceAlertWorkerStarted = true;
    let running = false;
    const timer = setInterval(async () => {
      if (running) return; running = true;
      try { const { runPriceAlertCycle } = await import('@/lib/priceAlertWorker'); await runPriceAlertCycle(); }
      catch (error) { console.error('Price alert worker failed:', safeErrorDetails(error)); }
      finally { running = false; }
    }, intervalSeconds(process.env.PRICE_ALERT_INTERVAL_SECONDS, 120, 120, 3600) * 1000);
    timer.unref();
  }
}

import { safeErrorDetails } from '@/lib/safeError';

const globalForWorkers = globalThis as unknown as { __demoPortfolioOrderWorkerStarted?: boolean; __priceAlertWorkerStarted?: boolean };

function intervalSeconds(raw: string | undefined, fallback: number, minimum: number, maximum: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.max(minimum, Math.min(maximum, parsed)) : fallback;
}

export function startWorkers() {
  if (!globalForWorkers.__demoPortfolioOrderWorkerStarted) {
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

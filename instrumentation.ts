const globalForOrderWorker = globalThis as unknown as {
  __demoPortfolioOrderWorkerStarted?: boolean;
};

export function register() {
  if (
    process.env.NEXT_RUNTIME !== 'nodejs' ||
    globalForOrderWorker.__demoPortfolioOrderWorkerStarted
  ) {
    return;
  }
  globalForOrderWorker.__demoPortfolioOrderWorkerStarted = true;
  const intervalSeconds = Math.max(
    15,
    Math.min(
      300,
      Number(process.env.DEMO_ORDER_PROCESS_INTERVAL_SECONDS || 30)
    )
  );
  const intervalMs = intervalSeconds * 1000;
  setInterval(async () => {
    try {
      const { processPendingPortfolioOrders } =
        await import('@/lib/portfolioOrderProcessor');
      await processPendingPortfolioOrders();
    } catch (error) {
      console.error(
        'Demo portfolio order worker failed:',
        error instanceof Error ? error.message : 'Unknown worker error'
      );
    }
  }, intervalMs);
}

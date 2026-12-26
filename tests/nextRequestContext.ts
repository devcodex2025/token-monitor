import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextRequest } from 'next/server';

// The fixtures call handlers directly, so initialize the stores normally supplied by Next.
Object.assign(globalThis, { AsyncLocalStorage });
const { createRequestStoreForAPI } = await import('next/dist/server/async-storage/request-store.js');
const { createWorkStore } = await import('next/dist/server/async-storage/work-store.js');
const { workAsyncStorage } = await import('next/dist/server/app-render/work-async-storage.external.js');
const { workUnitAsyncStorage } = await import('next/dist/server/app-render/work-unit-async-storage.external.js');
const { getImplicitTags } = await import('next/dist/server/lib/implicit-tags.js');
const { defaultConfig } = await import('next/dist/server/config-shared.js');

export async function withNextRequestContext<T>(request: NextRequest, handler: () => T) {
  const page = `${request.nextUrl.pathname}/route`;
  const implicitTags = await getImplicitTags(page, request.nextUrl.pathname, null);
  const requestStore = createRequestStoreForAPI(request, request.nextUrl, implicitTags, undefined, undefined, undefined);
  const workStore = createWorkStore({
    page,
    buildId: '',
    deploymentId: '',
    previouslyRevalidatedTags: [],
    renderOpts: {
      cacheLifeProfiles: {
        ...defaultConfig.cacheLife,
        default: { ...defaultConfig.cacheLife.default, stale: defaultConfig.experimental.staleTimes.dynamic },
      },
      staticPageGenerationTimeout: defaultConfig.staticPageGenerationTimeout,
      cacheComponents: false,
      validationLevel: 'warning',
      experimental: {
        authInterrupts: false,
        useCacheTimeout: defaultConfig.staticPageGenerationTimeout * 0.9,
        durableUseCacheEntries: false,
      },
      waitUntil: undefined,
      onClose: () => {},
      onAfterTaskError: undefined,
    },
  });

  return workUnitAsyncStorage.run(requestStore, () => workAsyncStorage.run(workStore, handler));
}

import { pages, type PublicPath } from '@/lib/search';

// Group records by product surface. Never send a mint, wallet, or search string
// as part of a Google Analytics URL or page title.
export function analyticsPage(pathname: string) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (Object.hasOwn(pages, path)) {
    return { path, title: pages[path as PublicPath][0] };
  }
  if (/^\/tokens\/[^/]+$/.test(path)) return { path: '/tokens/detail', title: 'Solana token details' };
  if (/^\/stocks\/[^/]+$/.test(path) && !/^\/stocks\/(new|issuers|analytics)$/.test(path)) {
    return { path: '/stocks/detail', title: 'Tokenized stock details' };
  }
  if (/^\/markets\/(bitcoin|ethereum|solana)$/.test(path)) {
    return { path, title: 'Crypto market chart' };
  }
  return null;
}

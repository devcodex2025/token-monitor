import type { MetadataRoute } from 'next';
import { absolute, pages } from '@/lib/search';

export default function sitemap(): MetadataRoute.Sitemap {
  return Object.keys(pages).map((path) => ({ url: absolute(path) }));
}

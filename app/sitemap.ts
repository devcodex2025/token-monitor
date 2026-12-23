import type { MetadataRoute } from 'next';
import { absolute, pages } from '@/lib/search';

const lastModified = new Date('2026-12-14');

export default function sitemap(): MetadataRoute.Sitemap {
  return Object.keys(pages).map((path) => ({
    url: absolute(path),
    lastModified,
    changeFrequency: path.startsWith('/guides/') ? 'monthly' : 'weekly',
    priority: path === '/' ? 1.0 : path.startsWith('/guides') ? 0.8 : 0.7,
  }));
}

import type { MetadataRoute } from 'next';
import { absolute } from '@/lib/search';

const aiBots = [
  'GPTBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-Web',
  'PerplexityBot',
  'anthropic-ai',
  'cohere-ai',
  'Google-Extended',
  'CCBot',
  'Bytespider',
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: ['/api/'] },
      ...aiBots.map((agent) => ({
        userAgent: agent,
        allow: '/',
        disallow: ['/api/'],
      })),
    ],
    sitemap: absolute('/sitemap.xml'),
  };
}

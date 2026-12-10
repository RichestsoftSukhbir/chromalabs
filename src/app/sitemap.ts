import type { MetadataRoute } from 'next';
import { EXERCISES } from '@/content/activities';
import { UNITS } from '@/content/course';
import { tools } from '@/content/tools';
import { publicOrigin } from '@/lib/auth/config';

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = publicOrigin();

  const paths = [
    '/', '/compose', '/learn', '/practice', '/presets', '/tools', '/lightroom-alternative', '/pricing', '/labs', '/support', '/terms', '/privacy',
    ...tools.map(({ slug }) => `/tools/${slug}`),
    ...UNITS.map(({ id }) => `/learn/${id}`),
    ...EXERCISES.map(({ id }) => `/practice/${id}`),
  ];
  return paths.map((path) => ({
    url: new URL(path, origin).href,
    lastModified: new Date(),
    changeFrequency: path === '/' ? 'weekly' as const : 'monthly' as const,
    priority: path === '/' ? 1 : path.startsWith('/tools/') || path === '/practice' ? 0.9 : 0.7,
  }));
}

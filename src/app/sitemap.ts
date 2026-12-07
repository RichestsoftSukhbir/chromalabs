import type { MetadataRoute } from 'next';
import { EXERCISES } from '@/content/activities';
import { UNITS } from '@/content/course';
import { appOrigin } from '@/lib/auth/config';

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = appOrigin() ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://chromalabs.vercel.app');

  const paths = [
    '/', '/learn', '/practice', '/presets', '/tools', '/tools/raw-to-jpg', '/tools/xmp-viewer', '/tools/color-palette-from-image', '/lightroom-alternative', '/pricing', '/labs', '/support', '/terms', '/privacy',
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

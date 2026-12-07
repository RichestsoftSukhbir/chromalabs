import type { MetadataRoute } from 'next';
import { EXERCISES } from '@/content/activities';
import { UNITS } from '@/content/course';
import { appOrigin } from '@/lib/auth/config';

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = appOrigin();
  if (!origin?.startsWith('https://')) return [];

  const paths = [
    '/', '/editor', '/learn', '/practice', '/presets', '/tools', '/pricing', '/labs', '/support',
    ...UNITS.map(({ id }) => `/learn/${id}`),
    ...EXERCISES.map(({ id }) => `/practice/${id}`),
  ];
  return paths.map((path) => ({ url: new URL(path, origin).href }));
}

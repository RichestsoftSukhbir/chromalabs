import type { MetadataRoute } from 'next';
import { appOrigin } from '@/lib/auth/config';

export default function robots(): MetadataRoute.Robots {
  const origin = appOrigin() ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://chromalabs.vercel.app');

  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/account', '/projects'] },
    sitemap: `${origin}/sitemap.xml`,
  };
}

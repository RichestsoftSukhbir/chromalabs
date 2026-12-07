import type { MetadataRoute } from 'next';
import { appOrigin } from '@/lib/auth/config';

export default function robots(): MetadataRoute.Robots {
  const origin = appOrigin();
  if (!origin?.startsWith('https://')) return { rules: { userAgent: '*', disallow: '/' } };

  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/account', '/projects'] },
    sitemap: `${origin}/sitemap.xml`,
  };
}

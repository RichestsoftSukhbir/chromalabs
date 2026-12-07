import type { MetadataRoute } from 'next';
import { publicOrigin } from '@/lib/auth/config';

export default function robots(): MetadataRoute.Robots {
  const origin = publicOrigin();

  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/account', '/projects'] },
    sitemap: `${origin}/sitemap.xml`,
  };
}

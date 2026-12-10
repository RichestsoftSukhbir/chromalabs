import { createServerClient } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';
import { authConfig, hasAuthCookie } from '@/lib/auth/config';

export async function proxy(request: NextRequest) {
  const config = authConfig();
  if (!config || !hasAuthCookie(request.cookies.getAll())) return NextResponse.next();

  let response = NextResponse.next({ request });
  const client = createServerClient(config.url, config.key, {
    cookieOptions: { secure: config.secure, httpOnly: true, sameSite: 'lax' },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (values, headers) => {
        for (const { name, value } of values) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of values) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers ?? {})) response.headers.set(name, value);
      },
    },
  });
  await client.auth.getClaims();
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = { matcher: ['/account', '/pricing', '/labs', '/api/billing/:path*', '/api/razorpay/access', '/api/razorpay/preset'] };

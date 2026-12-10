import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { authConfig, hasAuthCookie } from './config';

export async function authClient(writable = false) {
  const config = authConfig();
  if (!config) return null;
  const store = await cookies();
  return createServerClient(config.url, config.key, {
    cookieOptions: { secure: config.secure, httpOnly: true, sameSite: 'lax' },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (values) => {
        if (writable) values.forEach(({ name, value, options }) => store.set(name, value, options));
      },
    },
  });
}

export const currentUser = cache(async () => {
  if (!authConfig() || !hasAuthCookie((await cookies()).getAll())) return null;
  const client = await authClient();
  const { data } = await client!.auth.getUser();
  return data.user?.email_confirmed_at ? data.user : null;
});

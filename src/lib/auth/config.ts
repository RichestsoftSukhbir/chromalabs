const loopbackHosts = ['localhost', '127.0.0.1', '[::1]'];

function readOrigin(value: string | undefined, allowLocalHttp = true) {
  const url = value ? URL.parse(value.trim()) : null;
  if (!url || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
  if (url.protocol === 'https:' || (allowLocalHttp && url.protocol === 'http:' && loopbackHosts.includes(url.hostname))) return url.origin;
  return null;
}

export function appOrigin() {
  return readOrigin(process.env.CHROMALAB_APP_URL);
}

export function publicOrigin() {
  const configured = appOrigin();
  if (process.env.NODE_ENV !== 'production' && configured) return configured;
  if (configured?.startsWith('https://')) return configured;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return vercel ? `https://${vercel}` : 'https://chromalabs.vercel.app';
}

export function supabaseUrl() {
  return readOrigin(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NODE_ENV === 'development');
}

const supportedMethods = ['google', 'email'] as const;

export function authConfig() {
  const url = supabaseUrl();
  const key = (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)?.trim();
  const origin = appOrigin();
  if (!url || !key || !origin) return null;
  const configured = process.env.CHROMALAB_AUTH_METHODS?.split(',').map((method) => method.trim().toLowerCase());
  const methods = configured ? supportedMethods.filter((method) => configured.includes(method)) : [...supportedMethods];
  return { url, key, origin, methods, secure: origin.startsWith('https:') };
}

export function hasAuthCookie(cookies: { name: string }[]) {
  return cookies.some(({ name }) => /^sb-.*-auth-token(?:\.\d+)?$/.test(name));
}

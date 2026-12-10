import { NextRequest, NextResponse } from 'next/server';
import { authConfig } from '@/lib/auth/config';
import { authClient } from '@/lib/auth/server';
import { ACCESS_COOKIE, CHECKOUT_COOKIE } from '@/lib/billing/stripe';

const privateHeaders = { 'Cache-Control': 'private, no-store' };
const reply = (body: Record<string, string>, status = 200) => NextResponse.json(body, { status, headers: privateHeaders });
const failed = (message: string) => reply({ error: message }, 400);

export async function POST(request: NextRequest, { params }: RouteContext<'/api/auth/[action]'>) {
  const { action } = await params;
  const config = authConfig();
  if (!config) return reply({ error: 'Account setup is pending. You can keep editing as a guest.' }, 503);
  const requestOrigin = request.nextUrl.origin;
  const localDev = process.env.NODE_ENV === 'development' && ['localhost', '127.0.0.1'].includes(request.nextUrl.hostname);
  const origin = localDev ? requestOrigin : config.origin;
  if (request.headers.get('origin') !== origin && request.headers.get('origin') !== config.origin) return reply({ error: 'Open Account and billing from the configured ChromaLab address and try again.' }, 403);
  const client = (await authClient(true))!;
  const callback = `${origin}/api/auth/callback`;

  if (action === 'logout') {
    await client.auth.signOut({ scope: 'local' });
    const response = NextResponse.redirect(new URL('/account', origin), { status: 303, headers: privateHeaders });
    response.cookies.delete(ACCESS_COOKIE);
    response.cookies.delete(CHECKOUT_COOKIE);
    return response;
  }

  const parsed: unknown = await request.json().catch(() => null);
  if (!parsed || typeof parsed !== 'object') return failed('The request could not be read.');
  const data = parsed as Record<string, unknown>;

  if (action === 'oauth') {
    const provider = data.provider;
    if (provider !== 'google') return failed('Choose Google.');
    if (!config.methods.includes(provider)) return failed('This sign-in method is unavailable.');
    const { data: oauth, error } = await client.auth.signInWithOAuth({
      provider, options: { redirectTo: callback, skipBrowserRedirect: true },
    });
    return !error && oauth.url ? reply({ url: oauth.url }) : failed('This provider is unavailable. Try email or another provider.');
  }

  if (!config.methods.includes('email')) return failed('Email sign-in is unavailable.');

  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const password = typeof data.password === 'string' ? data.password : '';
  const token = typeof data.code === 'string' ? data.code.trim() : '';
  if (password.length > 128) return failed('Use a password of 128 characters or fewer.');
  if (['signup', 'reset', 'new-password'].includes(action) && password.length < 8) return failed('Use at least eight characters for the password.');

  if (action === 'new-password') {
    const { data: account } = await client.auth.getUser();
    if (!account.user?.email_confirmed_at) return reply({ error: 'Open a fresh password reset link or sign in again.' }, 401);
    const { error } = await client.auth.updateUser({ password });
    if (error) return failed('Could not change your password. Try a different password or request a new reset email.');
    await client.auth.signOut({ scope: 'others' });
    return reply({ url: '/account?auth=password-updated' });
  }

  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return failed('Enter a valid email address.');

  switch (action) {
    case 'signin': {
      const { data: session, error } = await client.auth.signInWithPassword({ email, password });
      if (error?.code === 'email_not_confirmed') return reply({ next: 'verify', notice: 'Open the verification email or enter its code here.' });
      if (error || !session.user?.email_confirmed_at) return failed('Sign-in failed. Check your details or reset your password.');
      return reply({ next: 'account' });
    }
    case 'signup': {
      const { data: result, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: callback } });
      if (result.session) {
        await client.auth.signOut({ scope: 'local' });
        return failed('Email verification is unavailable. Contact ChromaLab support.');
      }
      if (error?.code === 'over_email_send_rate_limit') return reply({ error: 'Too many verification requests. Wait before trying again.' }, 429);
      if (error && error.code !== 'user_already_exists') return failed('Could not send a verification email. Check the address or try again later.');
      return reply({ next: 'verify', notice: 'Open the verification link in this browser, or enter the code if your email includes one.' });
    }
    case 'resend': {
      const { error } = await client.auth.resend({ type: 'signup', email, options: { emailRedirectTo: callback } });
      if (error?.status === 429 || error?.code === 'over_email_send_rate_limit') {
        return reply({ error: 'Too many verification requests. Wait before trying again.' }, 429);
      }
      if (error && error.code !== 'user_not_found') {
        return failed('Could not resend the verification email. Check the address or contact ChromaLab support if this continues.');
      }
      return reply({ next: 'verify', notice: 'If verification is pending, check your inbox or spam for a new confirmation link or code.' });
    }
    case 'verify': {
      if (!/^\d{6,8}$/.test(token)) return failed('Enter the numeric code from your email.');
      const { data: result, error } = await client.auth.verifyOtp({ type: 'email', email, token });
      return !error && result.user?.email_confirmed_at ? reply({ next: 'account' }) : failed('That code is invalid or expired. Request another code.');
    }
    case 'forgot': {
      await client.auth.resetPasswordForEmail(email, { redirectTo: callback });
      return reply({ next: 'reset', notice: 'If this email has an account, open the reset link in this browser or enter the code from the email.' });
    }
    case 'reset': {
      if (!/^\d{6,8}$/.test(token)) return failed('Enter the numeric code from your email.');
      const { data: recovered, error } = await client.auth.verifyOtp({ type: 'recovery', email, token });
      if (error || !recovered.user?.email_confirmed_at) return failed('That code is invalid or expired. Request another code.');
      const { error: updateError } = await client.auth.updateUser({ password });
      if (updateError) {
        await client.auth.signOut({ scope: 'local' });
        return failed('Password update failed. Choose a different password and request another code.');
      }
      await client.auth.signOut({ scope: 'others' });
      return reply({ url: '/account?auth=password-updated' });
    }
    default: return new Response(null, { status: 404 });
  }
}

export async function GET(request: NextRequest, { params }: RouteContext<'/api/auth/[action]'>) {
  if ((await params).action !== 'callback') return new Response(null, { status: 404 });
  const config = authConfig();
  if (!config) return new Response(null, { status: 503 });
  const origin = process.env.NODE_ENV === 'development' && ['localhost', '127.0.0.1'].includes(request.nextUrl.hostname) ? request.nextUrl.origin : config.origin;
  const code = request.nextUrl.searchParams.get('code');
  if (!code) return NextResponse.redirect(new URL('/account?auth=failed', origin), { headers: privateHeaders });
  const client = (await authClient(true))!;
  let recovery = false;
  const { data: { subscription } } = client.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') recovery = true;
  });
  try {
    const flowId = request.nextUrl.searchParams.get('sb_flow_id') ?? undefined;
    const result = await client.auth.exchangeCodeForSession(code, { flowId });
    const path = result.error ? '/account?auth=failed' :
      recovery ? '/account?mode=new-password' : '/account';
    return NextResponse.redirect(new URL(path, origin), { headers: privateHeaders });
  } finally {
    subscription.unsubscribe();
  }
}

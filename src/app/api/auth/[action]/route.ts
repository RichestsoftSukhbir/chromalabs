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
  if (request.headers.get('origin') !== config.origin) return reply({ error: 'Open Account and billing from the configured ChromaLab address and try again.' }, 403);
  const client = (await authClient(true))!;

  if (action === 'logout') {
    await client.auth.signOut({ scope: 'local' });
    const response = NextResponse.redirect(new URL('/account', config.origin), { status: 303, headers: privateHeaders });
    response.cookies.delete(ACCESS_COOKIE);
    response.cookies.delete(CHECKOUT_COOKIE);
    return response;
  }

  const parsed: unknown = await request.json().catch(() => null);
  if (!parsed || typeof parsed !== 'object') return failed('The request could not be read.');
  const data = parsed as Record<string, unknown>;

  if (action === 'oauth') {
    const provider = data.provider;
    if (provider !== 'google' && provider !== 'github') return failed('Choose Google or GitHub.');
    if (!config.methods.includes(provider)) return failed('This sign-in method is unavailable.');
    const { data: oauth, error } = await client.auth.signInWithOAuth({
      provider, options: { redirectTo: `${config.origin}/api/auth/callback`, skipBrowserRedirect: true },
    });
    return !error && oauth.url ? reply({ url: oauth.url }) : failed('This provider is unavailable. Try email or another provider.');
  }

  if (!config.methods.includes('email')) return failed('Email sign-in is unavailable.');

  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const password = typeof data.password === 'string' ? data.password : '';
  const token = typeof data.code === 'string' ? data.code.trim() : '';
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return failed('Enter a valid email address.');
  if (password.length > 128) return failed('Use a password of 128 characters or fewer.');
  if (['signup', 'reset'].includes(action) && password.length < 8) return failed('Use at least eight characters for the password.');

  switch (action) {
    case 'signin': {
      const { data: session, error } = await client.auth.signInWithPassword({ email, password });
      if (error?.code === 'email_not_confirmed') return reply({ next: 'verify', notice: 'Enter the verification code sent when you signed up.' });
      if (error || !session.user?.email_confirmed_at) return failed('Sign-in failed. Check your details or reset your password.');
      return reply({ next: 'account' });
    }
    case 'signup': {
      const { data: result, error } = await client.auth.signUp({ email, password });
      if (result.session) {
        await client.auth.signOut({ scope: 'local' });
        return failed('Email verification is unavailable. Contact ChromaLab support.');
      }
      if (error && error.code !== 'user_already_exists') return failed('Could not start signup. Try again later.');
      return reply({ next: 'verify', notice: 'Check your email for the verification code. Existing members can sign in.' });
    }
    case 'resend': {
      await client.auth.resend({ type: 'signup', email });
      return reply({ next: 'verify', notice: 'If verification is pending, look for a new email.' });
    }
    case 'verify': {
      if (!/^\d{6,8}$/.test(token)) return failed('Enter the numeric code from your email.');
      const { data: result, error } = await client.auth.verifyOtp({ type: 'email', email, token });
      return !error && result.user?.email_confirmed_at ? reply({ next: 'account' }) : failed('That code is invalid or expired. Request another code.');
    }
    case 'forgot': {
      await client.auth.resetPasswordForEmail(email);
      return reply({ next: 'reset', notice: 'If this email has an account, a reset code will arrive shortly.' });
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
      return reply({ next: 'account' });
    }
    default: return new Response(null, { status: 404 });
  }
}

export async function GET(request: NextRequest, { params }: RouteContext<'/api/auth/[action]'>) {
  if ((await params).action !== 'callback') return new Response(null, { status: 404 });
  const config = authConfig();
  if (!config) return new Response(null, { status: 503 });
  const code = request.nextUrl.searchParams.get('code');
  const client = (await authClient(true))!;
  const success = code ? !(await client.auth.exchangeCodeForSession(code)).error : false;
  return NextResponse.redirect(new URL(success ? '/account' : '/account?auth=failed', config.origin), { headers: privateHeaders });
}

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/auth/[action]/route';

const origin = 'http://localhost:3000';
const callback = `${origin}/api/auth/callback`;
const auth = vi.hoisted(() => ({
  signUp: vi.fn(),
  resend: vi.fn(),
  signInWithOAuth: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  getUser: vi.fn(),
  updateUser: vi.fn(),
  onAuthStateChange: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  unsubscribe: vi.fn(),
}));

vi.mock('@/lib/auth/config', () => ({
  authConfig: () => ({ origin: 'http://localhost:3000', methods: ['email', 'google'] }),
}));
vi.mock('@/lib/auth/server', () => ({ authClient: async () => ({ auth }) }));

function post(action: string, body: Record<string, string>) {
  return POST(new NextRequest(`${origin}/api/auth/${action}`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }), { params: Promise.resolve({ action }) });
}

describe('Google and email account access', () => {
  beforeEach(() => vi.resetAllMocks());

  it('preserves the Google callback with email enabled', async () => {
    auth.signInWithOAuth.mockResolvedValue({ data: { url: 'https://example.supabase.co/auth/v1/authorize' } });
    expect((await post('oauth', { provider: 'google' })).status).toBe(200);
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: callback, skipBrowserRedirect: true },
    });
  });

  it('requests email confirmation for manual signup', async () => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });
    const response = await post('signup', { email: 'New@Example.com', password: 'test-password' });
    expect(await response.json()).toMatchObject({ next: 'verify' });
    expect(auth.signUp).toHaveBeenCalledWith({ email: 'new@example.com', password: 'test-password', options: { emailRedirectTo: callback } });
  });

  it.each([
    [{ code: 'email_address_not_authorized' }, 400, 'Could not resend'],
    [{ code: 'over_request_rate_limit', status: 429 }, 429, 'Too many verification requests'],
  ] as const)('reports verification resend failures (%j)', async (error, status, message) => {
    auth.resend.mockResolvedValue({ error });
    const response = await post('resend', { email: 'Test@Example.com' });
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: expect.stringContaining(message) });
    expect(auth.resend).toHaveBeenCalledWith({ type: 'signup', email: 'test@example.com', options: { emailRedirectTo: callback } });
  });

  it('keeps the resend response generic when the address has no account', async () => {
    auth.resend.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { code: 'user_not_found' } });
    const address = { email: 'test@example.com' };
    const accepted = await post('resend', address);
    const missing = await post('resend', address);
    expect(missing.status).toBe(accepted.status);
    expect(await missing.json()).toEqual(await accepted.json());
  });

  it('uses the app callback for password recovery and keeps the response generic', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ error: { code: 'user_not_found' } });
    expect(await (await post('forgot', { email: 'test@example.com' })).json()).toMatchObject({ next: 'reset' });
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('test@example.com', { redirectTo: callback });
  });

  it('opens the password form after a successful recovery exchange', async () => {
    let notify: (event: string) => void = () => {};
    auth.onAuthStateChange.mockImplementation((handler) => {
      notify = handler;
      return { data: { subscription: { unsubscribe: auth.unsubscribe } } };
    });
    auth.exchangeCodeForSession.mockImplementation(async () => {
      notify('PASSWORD_RECOVERY');
      return { error: null };
    });
    const response = await GET(new NextRequest(`${callback}?code=test-code&sb_flow_id=test-flow`), { params: Promise.resolve({ action: 'callback' }) });
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('test-code', { flowId: 'test-flow' });
    expect(response.headers.get('location')).toBe(`${origin}/account?mode=new-password`);
    expect(auth.unsubscribe).toHaveBeenCalled();
  });

  it('requires a verified signed-in user before accepting a new password', async () => {
    auth.getUser.mockResolvedValue({ data: { user: null } });
    expect((await post('new-password', { password: 'test-password' })).status).toBe(401);
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
});

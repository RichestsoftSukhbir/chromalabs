import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as billing } from '@/app/api/billing/[action]/route';
import { GET as access } from '@/app/api/razorpay/access/route';
import { GET as razorpayPreset } from '@/app/api/razorpay/preset/route';
import { LABS } from '@/lib/billing/labs';

const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/server', () => ({ currentUser }));
vi.mock('next/headers', () => ({ cookies: async () => new Map() }));

const email = 'owner@example.com';

function requestTool(action: string, query = '') {
  return billing(new NextRequest(`http://localhost:3000/api/billing/${action}${query}`), {
    params: Promise.resolve({ action }),
  });
}

describe('complimentary owner Pro access', () => {
  beforeEach(() => {
    vi.stubEnv('CHROMALAB_OWNER_EMAIL', email);
    vi.stubEnv('STRIPE_SECRET_KEY', undefined);
    vi.stubEnv('RAZORPAY_KEY_ID', undefined);
    currentUser.mockReset();
  });

  afterEach(() => vi.unstubAllEnvs());

  it('unlocks all shipped paid tool endpoints for the verified owner without a billing provider', async () => {
    currentUser.mockResolvedValue({ email: 'Owner@example.com', email_confirmed_at: '2026-12-09' });
    expect(await (await access()).json()).toEqual({ active: true });
    for (const action of ['smart-grade', 'export-profiles', 'contact-sheet']) {
      const response = await requestTool(action);
      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    }
    const query = `?lab=${LABS[0].id}`;
    expect((await requestTool('preset', query)).status).toBe(200);
    expect((await razorpayPreset(new NextRequest(`http://localhost:3000/api/razorpay/preset${query}`))).status).toBe(200);
  });

  it.each([
    null,
    { email, email_confirmed_at: null },
    { email: 'somebody-else@example.com', email_confirmed_at: '2026-12-09' },
  ])('keeps the tools locked for guests and accounts outside the grant (%j)', async (user) => {
    currentUser.mockResolvedValue(user);
    expect(await (await access()).json()).toEqual({ active: false });
    expect((await requestTool('smart-grade')).status).toBe(403);
    expect((await requestTool('preset', `?lab=${LABS[0].id}`)).status).toBe(403);
  });
});

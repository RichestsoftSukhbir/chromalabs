import { afterEach, describe, expect, it, vi } from 'vitest';
import { accessId, billingConfig, isCurrentProPrice, signAccess } from '@/lib/billing/stripe';

describe('Pro access credentials', () => {
  const id = 'sub_test123';
  const secret = 'test signing key with at least 32 characters';

  it('accepts a browser credential only for the signed subscription and secret', () => {
    const token = signAccess(id, secret);
    expect(accessId(token, secret)).toBe(id);
    expect(accessId(token.replace(id, 'sub_other'), secret)).toBeNull();
    expect(accessId(token, 'another secret')).toBeNull();
    expect(accessId(`${token}0`, secret)).toBeNull();
  });

  it('keeps recovery codes and browser credentials separate', () => {
    const code = signAccess(id, secret, 'recovery');
    expect(accessId(code, secret, 'recovery')).toBe(id);
    expect(accessId(code, secret)).toBeNull();
    expect(accessId(signAccess(id, secret), secret, 'recovery')).toBeNull();
  });
});


describe('INR Pro pricing', () => {
  afterEach(() => vi.unstubAllEnvs());

  const monthly = {
    active: true, currency: 'inr', unit_amount: 39900, billing_scheme: 'per_unit',
    recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' },
  } as const;

  it('accepts only the configured monthly and annual INR amounts and intervals', () => {
    expect(isCurrentProPrice(monthly, 'month')).toBe(true);
    expect(isCurrentProPrice(monthly, 'year')).toBe(false);
    expect(isCurrentProPrice({ ...monthly, currency: 'usd' }, 'month')).toBe(false);
    expect(isCurrentProPrice({ ...monthly, unit_amount: 399 }, 'month')).toBe(false);
    expect(isCurrentProPrice({ ...monthly, active: false }, 'month')).toBe(false);
    expect(isCurrentProPrice({ ...monthly, recurring: { ...monthly.recurring, usage_type: 'metered' } }, 'month')).toBe(false);
    expect(isCurrentProPrice({
      ...monthly, unit_amount: 399000, recurring: { ...monthly.recurring, interval: 'year' },
    }, 'year')).toBe(true);
  });

  it('keeps legacy subscription prices eligible without offering them at checkout', () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_unit_test');
    vi.stubEnv('CHROMALAB_APP_URL', 'http://localhost:3000');
    vi.stubEnv('CHROMALAB_BILLING_SECRET', 'test signing key with at least 32 characters');
    vi.stubEnv('STRIPE_PRO_INR_MONTHLY_PRICE', 'price_inr_month');
    vi.stubEnv('STRIPE_PRO_INR_ANNUAL_PRICE', undefined);
    vi.stubEnv('STRIPE_PRO_MONTHLY_PRICE', 'price_legacy_month');
    vi.stubEnv('STRIPE_PRO_ANNUAL_PRICE', 'price_legacy_year');

    const config = billingConfig();
    expect(config?.prices).toEqual({ month: 'price_inr_month', year: undefined });
    expect(config?.entitledPriceIds).toEqual(['price_inr_month', 'price_legacy_month', 'price_legacy_year']);
  });
});

import { createHmac, timingSafeEqual } from 'node:crypto';
import Stripe from 'stripe';
import { PRICES, PRO_CURRENCY, type BillingInterval } from './plans';

export const ACCESS_COOKIE = 'chromalab_pro';
export const CHECKOUT_COOKIE = 'chromalab_checkout';
export const AD_FREE_COOKIE = 'chromalab_ad_free';
export const AD_FREE_CHECKOUT_COOKIE = 'chromalab_ad_free_checkout';
export const AD_FREE_DAYS = 7;

export function billingStatus() {
  const missing = ['STRIPE_SECRET_KEY', 'CHROMALAB_BILLING_SECRET', 'STRIPE_PRO_INR_MONTHLY_PRICE or STRIPE_PRO_INR_ANNUAL_PRICE']
    .filter((key) => key.startsWith('STRIPE_PRO') ? !process.env.STRIPE_PRO_INR_MONTHLY_PRICE && !process.env.STRIPE_PRO_INR_ANNUAL_PRICE : !process.env[key]);
  return { configured: missing.length === 0, missing };
}

export function billingConfig() {
  const key = process.env.STRIPE_SECRET_KEY;
  const prices = {
    month: process.env.STRIPE_PRO_INR_MONTHLY_PRICE,
    year: process.env.STRIPE_PRO_INR_ANNUAL_PRICE,
  } satisfies Record<BillingInterval, string | undefined>;
  const entitledPriceIds = [...Object.values(prices), process.env.STRIPE_PRO_MONTHLY_PRICE, process.env.STRIPE_PRO_ANNUAL_PRICE]
    .filter((id): id is string => !!id);
  const secret = process.env.CHROMALAB_BILLING_SECRET;
  const appUrl = process.env.CHROMALAB_APP_URL;
  if (!key || !entitledPriceIds.length || !secret || secret.length < 32 || !appUrl) return null;

  const url = URL.parse(appUrl);
  if (!url || (url.protocol !== 'https:' &&
      (url.protocol !== 'http:' || !key.startsWith('sk_test_') || !['localhost', '127.0.0.1'].includes(url.hostname)))) return null;

  return {
    origin: url.origin,
    secure: url.protocol === 'https:',
    secret,
    prices,
    adFreePriceId: process.env.STRIPE_AD_FREE_7D_PRICE,
    entitledPriceIds,
    stripe: new Stripe(key, { timeout: 8000, maxNetworkRetries: 1 }),
  };
}

export type BillingConfig = NonNullable<ReturnType<typeof billingConfig>>;

export function signAccess(id: string, secret: string, purpose: 'browser' | 'recovery' = 'browser') {
  return `${id}.${createHmac('sha256', secret).update(`${purpose}:${id}`).digest('hex')}`;
}

export function accessId(cookie: string | undefined, secret: string, purpose: 'browser' | 'recovery' = 'browser') {
  if (!cookie || !/^sub_[a-zA-Z0-9]+\.[0-9a-f]{64}$/.test(cookie)) return null;
  const id = cookie.slice(0, cookie.indexOf('.'));
  return timingSafeEqual(Buffer.from(cookie), Buffer.from(signAccess(id, secret, purpose))) ? id : null;
}

export function signAdFree(expiresAt: number, secret: string) {
  const value = String(Math.floor(expiresAt));
  return `${value}.${createHmac('sha256', secret).update(`ad-free:${value}`).digest('hex')}`;
}

export function adFreeUntil(cookie: string | undefined, secret: string) {
  if (!cookie || !/^\d{10,14}\.[0-9a-f]{64}$/.test(cookie)) return null;
  const value = cookie.slice(0, cookie.indexOf('.'));
  const expiresAt = Number(value);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) return null;
  const expected = signAdFree(expiresAt, secret);
  if (!timingSafeEqual(Buffer.from(cookie), Buffer.from(expected))) return null;
  return expiresAt;
}

export function isPro(subscription: Stripe.Subscription, config: BillingConfig) {
  return ['active', 'trialing'].includes(subscription.status) &&
    subscription.items.data.some(({ price }) => config.entitledPriceIds.includes(price.id));
}

type CheckoutPrice = Pick<Stripe.Price, 'active' | 'currency' | 'unit_amount' | 'billing_scheme'> & {
  recurring: Pick<NonNullable<Stripe.Price['recurring']>, 'interval' | 'interval_count' | 'usage_type'> | null;
};

export function isCurrentProPrice(price: CheckoutPrice, interval: BillingInterval) {
  return price.active && price.currency === PRO_CURRENCY && price.unit_amount === PRICES[interval].rupees * 100 &&
    price.billing_scheme === 'per_unit' && price.recurring?.interval === interval &&
    price.recurring.interval_count === 1 && price.recurring.usage_type === 'licensed';
}

export async function findSubscription(config: BillingConfig, cookie?: string) {
  const id = accessId(cookie, config.secret);
  return id ? config.stripe.subscriptions.retrieve(id) : null;
}

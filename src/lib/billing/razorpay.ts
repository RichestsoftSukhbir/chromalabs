import { createHmac, timingSafeEqual } from 'node:crypto';
import { appOrigin } from '@/lib/auth/config';
import { ACCESS_COOKIE, accessId, signAccess } from './stripe';
import type { BillingInterval } from './plans';

export type RazorpaySubscription = { id: string; status: string; plan_id: string; notes?: Record<string, string> };

export function razorpayConfig() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  const accessSecret = process.env.CHROMALAB_BILLING_SECRET?.trim();
  const origin = appOrigin();
  const plans = { month: process.env.RAZORPAY_PRO_MONTHLY_PLAN_ID?.trim(), year: process.env.RAZORPAY_PRO_ANNUAL_PLAN_ID?.trim() } satisfies Record<BillingInterval, string | undefined>;
  if (!keyId || !keySecret || !webhookSecret || !accessSecret || accessSecret.length < 32 || !origin || !plans.month || !plans.year) return null;
  return { keyId, keySecret, webhookSecret, accessSecret, origin, plans };
}

export type RazorpayConfig = NonNullable<ReturnType<typeof razorpayConfig>>;

export function isRazorpayRequestOriginAllowed(requestOrigin: string | null, config: RazorpayConfig) {
  if (requestOrigin === config.origin) return true;
  if (process.env.NODE_ENV !== 'development' || !requestOrigin) return false;
  const requestUrl = URL.parse(requestOrigin);
  const configUrl = URL.parse(config.origin);
  return !!requestUrl && !!configUrl && requestUrl.protocol === 'http:' && configUrl.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(requestUrl.hostname) && requestUrl.hostname === configUrl.hostname;
}

export function razorpayStatus() {
  const missing = ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'CHROMALAB_BILLING_SECRET', 'RAZORPAY_PRO_MONTHLY_PLAN_ID', 'RAZORPAY_PRO_ANNUAL_PLAN_ID']
    .filter((name) => !process.env[name]);
  const shortSecret = !!process.env.CHROMALAB_BILLING_SECRET && (process.env.CHROMALAB_BILLING_SECRET.length < 32);
  return { configured: missing.length === 0 && !shortSecret, missing: shortSecret ? [...missing, 'CHROMALAB_BILLING_SECRET must be 32+ characters'] : missing };
}

async function api<T>(config: RazorpayConfig, path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64')}`);
  headers.set('Content-Type', 'application/json');
  const response = await fetch(`https://api.razorpay.com/v1${path}`, { ...init, headers, cache: 'no-store' });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof body?.error?.description === 'string' ? body.error.description : 'Razorpay request failed');
  return body as T;
}

export function createSubscription(config: RazorpayConfig, interval: BillingInterval, nonce: string) {
  return api<{ id: string; short_url?: string; plan_id: string }>(config, '/subscriptions', {
    method: 'POST',
    body: JSON.stringify({ plan_id: config.plans[interval], total_count: interval === 'month' ? 120 : 10, customer_notify: 1, notes: { chromalab_nonce: nonce } }),
  });
}

export function getSubscription(config: RazorpayConfig, id: string) {
  return api<RazorpaySubscription>(config, `/subscriptions/${encodeURIComponent(id)}`);
}

export function isRazorpayActive(subscription: RazorpaySubscription | null | undefined) {
  return !!subscription && ['active', 'authenticated'].includes(subscription.status);
}

export function subscriptionFromCookie(cookie: string | undefined, config: RazorpayConfig) {
  const id = accessId(cookie, config.accessSecret);
  return id && /^sub_[A-Za-z0-9]+$/.test(id) ? getSubscription(config, id).catch(() => null) : Promise.resolve(null);
}

export function verifyCheckoutSignature(paymentId: string, subscriptionId: string, signature: string, config: RazorpayConfig) {
  const expected = createHmac('sha256', config.keySecret).update(`${paymentId}|${subscriptionId}`).digest('hex');
  return signature.length === expected.length && timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

export function verifyWebhookSignature(body: string, signature: string, config: RazorpayConfig) {
  const expected = createHmac('sha256', config.webhookSecret).update(body).digest('hex');
  return signature.length === expected.length && timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

export function accessCookie(config: RazorpayConfig, subscriptionId: string) {
  return { name: ACCESS_COOKIE, value: signAccess(subscriptionId, config.accessSecret), options: { httpOnly: true, sameSite: 'lax' as const, secure: config.origin.startsWith('https:'), path: '/', maxAge: 400 * 86400 } };
}

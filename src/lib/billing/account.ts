import { createClient } from '@supabase/supabase-js';
import type Stripe from 'stripe';
import { currentUser } from '@/lib/auth/server';
import { supabaseUrl } from '@/lib/auth/config';
import { findSubscription, isPro, type BillingConfig } from './stripe';

function accountDatabase() {
  const url = supabaseUrl();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

export function billingLinkConfigured() {
  return !!supabaseUrl() && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
}

/** The database primary key prevents a purchase from being attached to two accounts. */
export async function linkSubscription(userId: string, subscriptionId: string) {
  const client = accountDatabase();
  if (!client) return false;
  const { error } = await client.from('billing_links').insert({ user_id: userId, subscription_id: subscriptionId });
  if (!error) return true;
  if (error.code !== '23505') return false;
  const existing = await client.from('billing_links').select('user_id').eq('subscription_id', subscriptionId).maybeSingle();
  return existing.data?.user_id === userId;
}

export async function accountSubscription(config: BillingConfig, userId: string) {
  const client = accountDatabase();
  if (!client) return null;
  const { data, error } = await client.from('billing_links').select('subscription_id').eq('user_id', userId)
    .order('created_at', { ascending: false }).limit(8);
  if (error) throw new Error('Billing links could not be loaded.');
  const subscriptions = await Promise.all((data ?? []).map(({ subscription_id }) =>
    config.stripe.subscriptions.retrieve(subscription_id),
  ));
  return subscriptions.find((subscription) => isPro(subscription, config)) ??
    subscriptions.find((subscription) => canManage(subscription)) ?? subscriptions[0] ?? null;
}

export function canManage(subscription: Stripe.Subscription) {
  return !['canceled', 'incomplete_expired'].includes(subscription.status);
}

export async function resolveSubscription(config: BillingConfig, guestCookie?: string) {
  const user = await currentUser();
  const account = user ? await accountSubscription(config, user.id) : null;
  if (account && isPro(account, config)) return account;
  const guest = await findSubscription(config, guestCookie);
  return guest && isPro(guest, config) ? guest : account ?? guest;
}

export function hostedBillingPortal() {
  const value = process.env.STRIPE_PORTAL_LOGIN_URL;
  const url = value ? URL.parse(value) : null;
  return url?.origin === 'https://billing.stripe.com' && url.pathname.startsWith('/p/login/') ? url.href : null;
}

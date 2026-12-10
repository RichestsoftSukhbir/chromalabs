import { cookies } from 'next/headers';
import { cache } from 'react';
import { currentUser } from '@/lib/auth/server';
import { resolveSubscription } from './account';
import { isRazorpayActive, razorpayConfig, subscriptionFromCookie } from './razorpay';
import { ACCESS_COOKIE, billingConfig, isPro } from './stripe';

export const ownerProAccess = cache(async () => {
  const ownerEmail = process.env.CHROMALAB_OWNER_EMAIL?.trim().toLowerCase();
  if (!ownerEmail) return false;
  const user = await currentUser();
  return !!user?.email_confirmed_at && user.email?.toLowerCase() === ownerEmail;
});

export const hasProAccess = cache(async () => {
  if (await ownerProAccess()) return true;

  const cookie = (await cookies()).get(ACCESS_COOKIE)?.value;
  const razorpay = razorpayConfig();
  if (razorpay && cookie) {
    const subscription = await subscriptionFromCookie(cookie, razorpay).catch(() => null);
    if (isRazorpayActive(subscription)) return true;
  }
  const stripe = billingConfig();
  const subscription = stripe && await resolveSubscription(stripe, cookie).catch(() => null);
  return !!(stripe && subscription && isPro(subscription, stripe));
});

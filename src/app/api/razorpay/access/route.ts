import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { isRazorpayActive, razorpayConfig, subscriptionFromCookie } from '@/lib/billing/razorpay';
import { ACCESS_COOKIE, billingConfig, isPro } from '@/lib/billing/stripe';
import { resolveSubscription } from '@/lib/billing/account';

export async function GET() {
  const config = razorpayConfig();
  const cookieJar = await cookies();
  const cookie = cookieJar.get(ACCESS_COOKIE)?.value;
  if (config) {
    const subscription = await subscriptionFromCookie(cookie, config).catch(() => null);
    if (subscription && isRazorpayActive(subscription)) return NextResponse.json({ active: true }, { headers: { 'Cache-Control': 'private, no-store' } });
  }
  const stripe = billingConfig();
  const stripeSubscription = stripe ? await resolveSubscription(stripe, cookie).catch(() => null) : null;
  return NextResponse.json({ active: !!stripeSubscription && !!stripe && isPro(stripeSubscription, stripe) }, { headers: { 'Cache-Control': 'private, no-store' } });
}

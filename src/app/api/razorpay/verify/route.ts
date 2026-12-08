import { NextRequest, NextResponse } from 'next/server';
import { accessCookie, getSubscription, isRazorpayActive, isRazorpayRequestOriginAllowed, razorpayConfig, verifyCheckoutSignature } from '@/lib/billing/razorpay';

export async function POST(request: NextRequest) {
  const config = razorpayConfig();
  if (!config) return Response.json({ error: 'Razorpay billing is not configured.' }, { status: 503 });
  if (!isRazorpayRequestOriginAllowed(request.headers.get('origin'), config)) return Response.json({ error: 'Open checkout from the ChromaLab site.' }, { status: 403 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const paymentId = typeof body?.razorpay_payment_id === 'string' ? body.razorpay_payment_id : '';
  const subscriptionId = typeof body?.razorpay_subscription_id === 'string' ? body.razorpay_subscription_id : '';
  const signature = typeof body?.razorpay_signature === 'string' ? body.razorpay_signature : '';
  if (!/^pay_[A-Za-z0-9]+$/.test(paymentId) || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId) || !verifyCheckoutSignature(paymentId, subscriptionId, signature, config)) {
    return Response.json({ error: 'Razorpay payment verification failed.' }, { status: 400 });
  }
  const subscription = await getSubscription(config, subscriptionId).catch(() => null);
  if (!isRazorpayActive(subscription)) return Response.json({ error: 'The subscription is not active yet. Please wait for confirmation.' }, { status: 409 });
  const response = NextResponse.json({ ok: true, redirect: '/account?billing=activated' }, { headers: { 'Cache-Control': 'private, no-store' } });
  const cookie = accessCookie(config, subscriptionId);
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}

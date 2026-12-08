import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  ACCESS_COOKIE, AD_FREE_CHECKOUT_COOKIE, AD_FREE_COOKIE, AD_FREE_DAYS, CHECKOUT_COOKIE, accessId, billingConfig,
  findSubscription, isCurrentProPrice, isPro, signAccess, signAdFree,
} from '@/lib/billing/stripe';
import { currentUser } from '@/lib/auth/server';
import { canManage, linkSubscription, resolveSubscription } from '@/lib/billing/account';
import { EXPORT_PROFILES } from '@/lib/billing/export-profiles';
import { LABS } from '@/lib/billing/labs';
import { toChromaFile } from '@/lib/recipe/files';
import { applyPartial, defaultRecipe } from '@/lib/recipe/recipe';

function go(origin: string, path: string) {
  const response = NextResponse.redirect(new URL(path, origin), 303);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

function unlock(config: NonNullable<ReturnType<typeof billingConfig>>, subscriptionId: string) {
  const response = go(config.origin, '/labs');
  response.cookies.set(ACCESS_COOKIE, signAccess(subscriptionId, config.secret), {
    httpOnly: true, sameSite: 'lax', secure: config.secure, path: '/', maxAge: 400 * 86400,
  });
  response.cookies.delete(CHECKOUT_COOKIE);
  return response;
}

export async function POST(request: NextRequest, { params }: RouteContext<'/api/billing/[action]'>) {
  const { action } = await params;
  if (!['checkout', 'adfree-checkout', 'portal', 'recovery', 'restore', 'link'].includes(action)) return new Response(null, { status: 404 });
  const config = billingConfig();
  if (!config) return go(request.nextUrl.origin, '/pricing?billing=unavailable');
  if (request.headers.get('origin') !== config.origin) return new Response(null, { status: 403 });

  try {
    if (action === 'adfree-checkout') {
      if (!config.adFreePriceId) return go(config.origin, '/pricing?billing=unavailable');
      const pending = request.cookies.get(AD_FREE_CHECKOUT_COOKIE)?.value;
      const nonce = pending && /^[a-f0-9-]{36}$/.test(pending) ? pending : randomUUID();
      const session = await config.stripe.checkout.sessions.create({
        mode: 'payment',
        line_items: [{ price: config.adFreePriceId, quantity: 1 }],
        client_reference_id: nonce,
        success_url: `${config.origin}/api/billing/adfree-complete?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${config.origin}/pricing?billing=canceled`,
      }, { idempotencyKey: `chromalab-adfree-${nonce}` });
      if (!session.url) return go(config.origin, '/pricing?billing=unavailable');
      const response = go(config.origin, session.url);
      response.cookies.set(AD_FREE_CHECKOUT_COOKIE, nonce, { httpOnly: true, sameSite: 'lax', secure: config.secure, path: '/', maxAge: 86400 });
      return response;
    }
    if (action === 'restore') {
      const code = (await request.formData()).get('code');
      const id = typeof code === 'string' && code.length <= 160 ? accessId(code.trim(), config.secret, 'recovery') : null;
      const recovered = id ? await config.stripe.subscriptions.retrieve(id) : null;
      return recovered && isPro(recovered, config) ? unlock(config, recovered.id) : go(config.origin, '/pricing?billing=invalid-code');
    }
    const guestCookie = request.cookies.get(ACCESS_COOKIE)?.value;
    if (action === 'link') {
      const user = await currentUser();
      const guest = await findSubscription(config, guestCookie);
      if (!user || !guest || !isPro(guest, config)) return go(config.origin, '/account?billing=no-purchase');
      const owner = guest.metadata.chromalab_user_id;
      if (owner && owner !== user.id) return go(config.origin, '/account?billing=link-failed');
      const linked = await linkSubscription(user.id, guest.id);
      return go(config.origin, linked ? '/account?billing=linked' : '/account?billing=link-failed');
    }
    const subscription = await resolveSubscription(config, guestCookie);
    if (action === 'recovery') {
      if (!subscription || !isPro(subscription, config)) return new Response(null, { status: 403 });
      return new Response(signAccess(subscription.id, config.secret, 'recovery') + '\n', { headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': 'attachment; filename="chromalab-pro-recovery.txt"',
        'Cache-Control': 'private, no-store',
      } });
    }
    const customer = subscription && (typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id);
    if (action === 'portal' || (subscription && canManage(subscription))) {
      if (!customer) return go(config.origin, '/pricing?billing=unavailable');
      const portal = await config.stripe.billingPortal.sessions.create({ customer, return_url: `${config.origin}/pricing` });
      return go(config.origin, portal.url);
    }

    const interval = (await request.formData()).get('interval');
    if (interval !== 'month' && interval !== 'year') return new Response(null, { status: 400 });
    const priceId = config.prices[interval];
    if (!priceId) return go(config.origin, '/pricing?billing=unavailable');
    const price = await config.stripe.prices.retrieve(priceId);
    if (!isCurrentProPrice(price, interval)) return go(config.origin, '/pricing?billing=unavailable');

    const pending = request.cookies.get(CHECKOUT_COOKIE)?.value;
    const nonce = pending && /^[a-f0-9-]{36}$/.test(pending) ? pending : randomUUID();
    const user = await currentUser();
    const session = await config.stripe.checkout.sessions.create({
      mode: 'subscription',
      ...(customer ? { customer } : user?.email ? { customer_email: user.email } : {}),
      ...(user ? { subscription_data: { metadata: { chromalab_user_id: user.id } } } : {}),
      allowed_payment_method_types: ['card'],
      line_items: [{ price: price.id, quantity: 1 }],
      client_reference_id: nonce,
      success_url: `${config.origin}/api/billing/complete?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${config.origin}/pricing?billing=canceled`,
    }, { idempotencyKey: `chromalab-${nonce}-${price.id}-${user?.id ?? 'guest'}` });
    if (!session.url) return go(config.origin, '/pricing?billing=unavailable');
    const response = go(config.origin, session.url);
    response.cookies.set(CHECKOUT_COOKIE, nonce, { httpOnly: true, sameSite: 'lax', secure: config.secure, path: '/', maxAge: 86400 });
    return response;
  } catch {
    return go(config.origin, '/pricing?billing=unavailable');
  }
}

export async function GET(request: NextRequest, { params }: RouteContext<'/api/billing/[action]'>) {
  const { action } = await params;
  if (action !== 'complete' && action !== 'adfree-complete' && action !== 'preset' && action !== 'export-profiles' && action !== 'contact-sheet' && action !== 'smart-grade') return new Response(null, { status: 404 });
  const config = billingConfig();
  if (action === 'adfree-complete') {
    if (!config?.adFreePriceId) return go(request.nextUrl.origin, '/pricing?billing=unavailable');
    const nonce = request.cookies.get(AD_FREE_CHECKOUT_COOKIE)?.value;
    const id = request.nextUrl.searchParams.get('session_id');
    if (!nonce || !id || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) return go(config.origin, '/pricing?billing=unavailable');
    try {
      const session = await config.stripe.checkout.sessions.retrieve(id, { expand: ['line_items'] });
      const purchased = session.line_items?.data.some((item) => {
        const priceId = typeof item.price === 'string' ? item.price : item.price?.id;
        return priceId === config.adFreePriceId;
      });
      if (session.client_reference_id !== nonce || session.mode !== 'payment' || session.status !== 'complete' || session.payment_status !== 'paid' || !purchased) {
        return go(config.origin, '/pricing?billing=unavailable');
      }
      const expiresAt = Date.now() + AD_FREE_DAYS * 86400 * 1000;
      const response = go(config.origin, '/pricing?billing=adfree-activated');
      response.cookies.set(AD_FREE_COOKIE, signAdFree(expiresAt, config.secret), { httpOnly: true, sameSite: 'lax', secure: config.secure, path: '/', maxAge: AD_FREE_DAYS * 86400 });
      response.cookies.delete(AD_FREE_CHECKOUT_COOKIE);
      return response;
    } catch {
      return go(config.origin, '/pricing?billing=unavailable');
    }
  }
  if (action === 'export-profiles' || action === 'contact-sheet' || action === 'smart-grade') {
    const subscription = config && await resolveSubscription(config, request.cookies.get(ACCESS_COOKIE)?.value).catch(() => null);
    if (!config || !subscription || !isPro(subscription, config)) return new Response(null, { status: 403 });
    const payload = action === 'contact-sheet' ? { maxPhotos: 36 } : action === 'smart-grade' ? { feature: 'smart-grade', local: true } : EXPORT_PROFILES;
    return Response.json(payload, { headers: { 'Cache-Control': 'private, no-store' } });
  }
  if (action === 'preset') {
    const lab = LABS.find(({ id }) => id === request.nextUrl.searchParams.get('lab'));
    if (!lab) return new Response(null, { status: 404 });
    if (!config) return new Response(null, { status: 403 });
    const subscription = await resolveSubscription(config, request.cookies.get(ACCESS_COOKIE)?.value).catch(() => null);
    if (!subscription || !isPro(subscription, config)) return new Response(null, { status: 403 });
    const preset = toChromaFile(lab.preset, applyPartial(defaultRecipe(), lab.recipe), 'ChromaLab');
    return new Response(preset, { headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="${lab.id}.chroma"`,
      'Cache-Control': 'private, no-store',
    } });
  }
  if (!config) return go(request.nextUrl.origin, '/pricing?billing=unavailable');
  const nonce = request.cookies.get(CHECKOUT_COOKIE)?.value;
  const id = request.nextUrl.searchParams.get('session_id');
  if (!nonce || !id || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) return go(config.origin, '/pricing?billing=unavailable');

  try {
    const session = await config.stripe.checkout.sessions.retrieve(id, { expand: ['subscription'] });
    const subscription = session.subscription;
    if (session.client_reference_id !== nonce || session.mode !== 'subscription' || session.status !== 'complete' || session.payment_status !== 'paid' ||
        !subscription || typeof subscription === 'string' || !isPro(subscription, config)) {
      return go(config.origin, '/pricing?billing=unavailable');
    }
    const user = await currentUser();
    if (user && subscription.metadata.chromalab_user_id === user.id) {
      await linkSubscription(user.id, subscription.id).catch(() => false);
    }
    return unlock(config, subscription.id);
  } catch {
    return go(config.origin, '/pricing?billing=unavailable');
  }
}

import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { toChromaFile } from '@/lib/recipe/files';
import { applyPartial, defaultRecipe } from '@/lib/recipe/recipe';
import { LABS } from '@/lib/billing/labs';
import { ACCESS_COOKIE } from '@/lib/billing/stripe';
import { isRazorpayActive, razorpayConfig, subscriptionFromCookie } from '@/lib/billing/razorpay';

export async function GET(request: NextRequest) {
  const config = razorpayConfig();
  const lab = LABS.find(({ id }) => id === request.nextUrl.searchParams.get('lab'));
  if (!config || !lab) return new Response(null, { status: 404 });
  const cookie = (await cookies()).get(ACCESS_COOKIE)?.value;
  const subscription = await subscriptionFromCookie(cookie, config).catch(() => null);
  if (!isRazorpayActive(subscription)) return new Response(null, { status: 403 });
  return new Response(toChromaFile(lab.preset, applyPartial(defaultRecipe(), lab.recipe), 'ChromaLab'), { headers: {
    'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${lab.id}.chroma"`, 'Cache-Control': 'private, no-store',
  } });
}

import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createSubscription, isRazorpayRequestOriginAllowed, razorpayConfig } from '@/lib/billing/razorpay';
import type { BillingInterval } from '@/lib/billing/plans';

export async function POST(request: NextRequest) {
  const config = razorpayConfig();
  if (!config) return Response.json({ error: 'Razorpay billing is not configured.' }, { status: 503 });
  if (!isRazorpayRequestOriginAllowed(request.headers.get('origin'), config)) return Response.json({ error: 'Open checkout from the ChromaLab site.' }, { status: 403 });
  const form = await request.formData();
  const interval = form.get('interval');
  if (interval !== 'month' && interval !== 'year') return Response.json({ error: 'Choose a billing interval.' }, { status: 400 });
  try {
    const subscription = await createSubscription(config, interval as BillingInterval, randomUUID());
    return NextResponse.json({ keyId: config.keyId, subscriptionId: subscription.id, name: 'ChromaLab Pro', description: interval === 'month' ? 'Monthly Pro access' : 'Annual Pro access' }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Could not start Razorpay checkout.' }, { status: 502 });
  }
}

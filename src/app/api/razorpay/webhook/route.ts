import { NextRequest } from 'next/server';
import { razorpayConfig, verifyWebhookSignature } from '@/lib/billing/razorpay';

export async function POST(request: NextRequest) {
  const config = razorpayConfig();
  if (!config) return new Response('Razorpay is not configured', { status: 503 });
  const body = await request.text();
  const signature = request.headers.get('x-razorpay-signature') ?? '';
  if (!verifyWebhookSignature(body, signature, config)) return new Response('Invalid signature', { status: 400 });
  const eventId = request.headers.get('x-razorpay-event-id');
  const event = JSON.parse(body) as { event?: string };
  console.info('[razorpay webhook]', eventId ?? 'unknown', event.event ?? 'unknown');
  return Response.json({ received: true });
}

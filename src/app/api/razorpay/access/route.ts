import { NextResponse } from 'next/server';
import { hasProAccess } from '@/lib/billing/access';

export async function GET() {
  return NextResponse.json({ active: await hasProAccess() }, { headers: { 'Cache-Control': 'private, no-store' } });
}

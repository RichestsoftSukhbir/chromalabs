// Collaboration backend for Compose.
//   GET  /api/collab/config               public Supabase settings for Realtime + who is signed in
//   PUT  /api/collab/upload?s=<id>&n=<name>  store a shared file (project snapshot or layer PNG)
//   GET  /api/collab/file?s=<id>&n=<name>    read it back
// A session id is a random UUID: knowing the invite link is what grants access.

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { authConfig, supabaseUrl } from '@/lib/auth/config';
import { currentUser } from '@/lib/auth/server';

const BUCKET = 'collab';
const MAX_BYTES = 80 * 1024 * 1024;
const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NAME = /^(snapshot\.chromalab|layers\/[a-z0-9-]{8,64}\.png)$/;
const headers = { 'Cache-Control': 'private, no-store' };

function storage() {
  const url = supabaseUrl(), key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).storage : null;
}

function target(req: NextRequest) {
  const s = req.nextUrl.searchParams.get('s') ?? '', n = req.nextUrl.searchParams.get('n') ?? '';
  return SESSION.test(s) && NAME.test(n) ? `sessions/${s}/${n}` : null;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (action === 'config') {
    const auth = authConfig();
    const enabled = !!auth && !!storage();
    const user = enabled ? await currentUser().catch(() => null) : null;
    const meta = (user?.user_metadata ?? {}) as { full_name?: string; name?: string };
    return NextResponse.json({
      enabled, url: enabled ? auth!.url : null, key: enabled ? auth!.key : null,
      user: user ? { id: user.id, name: meta.full_name || meta.name || user.email?.split('@')[0] || 'Member' } : null,
    }, { headers });
  }
  if (action === 'file') {
    const path = target(req), st = storage();
    if (!path || !st) return new NextResponse(null, { status: 404, headers });
    const { data, error } = await st.from(BUCKET).download(path);
    if (error || !data) return new NextResponse(null, { status: 404, headers });
    return new NextResponse(data, { headers: { ...headers, 'Content-Type': data.type || 'application/octet-stream' } });
  }
  return new NextResponse(null, { status: 404, headers });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const path = target(req), st = storage();
  if (action !== 'upload' || !path || !st) return new NextResponse(null, { status: 404, headers });
  const size = Number(req.headers.get('content-length') ?? 0);
  if (size > MAX_BYTES) return NextResponse.json({ error: 'File too large to share.' }, { status: 413, headers });
  const body = await req.arrayBuffer();
  if (!body.byteLength || body.byteLength > MAX_BYTES) return NextResponse.json({ error: 'Empty or too large.' }, { status: 413, headers });
  const type = path.endsWith('.png') ? 'image/png' : 'application/zip';
  let { error } = await st.from(BUCKET).upload(path, body, { upsert: true, contentType: type });
  // first share on this project: create the private bucket, then retry once
  if (error && /bucket not found/i.test(error.message)) {
    await st.createBucket(BUCKET, { public: false, fileSizeLimit: MAX_BYTES });
    ({ error } = await st.from(BUCKET).upload(path, body, { upsert: true, contentType: type }));
  }
  if (error) return NextResponse.json({ error: 'Could not store the shared file.' }, { status: 502, headers });
  return NextResponse.json({ ok: true }, { headers });
}

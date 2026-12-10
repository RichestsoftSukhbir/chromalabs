'use client';

// Real-time collaboration for Compose, on Supabase Realtime (presence + broadcast).
// Layer pixels travel as PNG files through /api/collab; the channel only carries the
// document's structure, so messages stay small. Each committed change is sent as the
// whole layer list (last writer wins per layer); unchanged canvases are not re-sent.

import { create } from 'zustand';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { toast } from '@/components/ui/Toast';
import { canvasFrom, renderShape, renderText, uid, type Doc, type Layer, type LayerGroup } from './doc';
import { readProjectFile, writeProjectFile } from './files';
import { useCompose } from './store';

export type Peer = { id: string; name: string; color: string; signedIn: boolean; joinedAt: number; x?: number; y?: number };
type Config = { enabled: boolean; url: string | null; key: string | null; user: { id: string; name: string } | null };

type CollabState = {
  session: string | null;
  me: Peer | null;
  peers: Record<string, Peer>;
  status: 'idle' | 'connecting' | 'live' | 'error';
  config: Config | null;
  set: (p: Partial<CollabState>) => void;
};
export const useCollab = create<CollabState>()((set) => ({ session: null, me: null, peers: {}, status: 'idle', config: null, set: (p) => set(p) }));

const COLORS = ['#ff6b6b', '#ffa94d', '#ffd43b', '#69db7c', '#38d9a9', '#4dabf7', '#748ffc', '#da77f2', '#f783ac'];
const S = () => useCompose.getState();
const C = () => useCollab.getState();

export async function collabConfig(force = false): Promise<Config> {
  if (C().config && !force) return C().config!;
  const r = await fetch('/api/collab/config', { cache: 'no-store' });
  const cfg = (r.ok ? await r.json() : { enabled: false, url: null, key: null, user: null }) as Config;
  C().set({ config: cfg });
  return cfg;
}

export const inviteLink = (session: string) => `${location.origin}/compose?collab=${session}`;

// ---------------------------------------------------------------------------
// shared files

async function upload(session: string, name: string, body: Blob) {
  const r = await fetch(`/api/collab/upload?s=${session}&n=${encodeURIComponent(name)}`, { method: 'PUT', body });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Upload failed.');
}
async function download(session: string, name: string) {
  const r = await fetch(`/api/collab/file?s=${session}&n=${encodeURIComponent(name)}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('This shared file is not available.');
  return r.blob();
}

/** Every canvas gets one stable remote name; a canvas is never changed after it is placed in a layer. */
const sent = new WeakMap<HTMLCanvasElement, string>();
const received = new Map<string, Promise<HTMLCanvasElement>>();
const png = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), 'image/png'));

async function ref(session: string, c: HTMLCanvasElement): Promise<string> {
  const known = sent.get(c);
  if (known) return known;
  const name = `layers/${uid().replace(/[^a-z0-9-]/gi, '').toLowerCase().slice(0, 36) || Math.random().toString(36).slice(2)}.png`;
  sent.set(c, name);
  try { await upload(session, name, await png(c)); }
  catch (e) { sent.delete(c); throw e; }
  received.set(name, Promise.resolve(c));
  return name;
}
function fetchCanvas(session: string, name: string): Promise<HTMLCanvasElement> {
  let p = received.get(name);
  if (!p) {
    p = download(session, name).then(async (b) => {
      const bmp = await createImageBitmap(b, { premultiplyAlpha: 'none' });
      try { const c = canvasFrom(bmp); sent.set(c, name); return c; } finally { bmp.close(); }
    });
    p.catch(() => received.delete(name));
    received.set(name, p);
  }
  return p;
}

// ---------------------------------------------------------------------------
// document structure on the wire

type WireLayer = Record<string, unknown> & { id: string; kind: Layer['kind']; canvasRef?: string; maskRef?: string; sourceRef?: string };
type WireDoc = { id: string; name: string; width: number; height: number; ppi?: number; groups?: LayerGroup[]; layers: WireLayer[] };

async function toWire(session: string, d: Doc): Promise<WireDoc> {
  const layers = await Promise.all(d.layers.map(async (l) => {
    const w: WireLayer = { ...(l as unknown as WireLayer) };
    delete w.canvas; delete w.mask; delete w.smart;
    // text and shapes are redrawn from their settings; pixels go as files
    if (l.kind === 'pixel') w.canvasRef = await ref(session, l.canvas);
    if (l.mask) { w.maskRef = await ref(session, l.mask.canvas); w.maskMeta = { x: l.mask.x, y: l.mask.y, enabled: l.mask.enabled, linked: l.mask.linked }; }
    if (l.kind === 'pixel' && l.smart) { const { source, ...rest } = l.smart; w.smart = rest; w.sourceRef = await ref(session, source); }
    return w;
  }));
  return { id: d.id, name: d.name, width: d.width, height: d.height, ppi: d.ppi, groups: d.groups, layers };
}

async function fromWire(session: string, w: WireDoc, base: Doc | null): Promise<Doc> {
  const layers = await Promise.all(w.layers.map(async (wl) => {
    const { canvasRef, maskRef, sourceRef, maskMeta, smart, ...rest } = wl as WireLayer & { maskMeta?: { x: number; y: number; enabled: boolean; linked?: boolean }; smart?: Record<string, unknown> };
    const l = { ...rest, mask: null } as unknown as Layer & { canvas?: HTMLCanvasElement; smart?: unknown };
    if (l.kind === 'text') l.canvas = renderText(l.text);
    if (l.kind === 'shape') l.canvas = renderShape(l.shape);
    if (canvasRef) l.canvas = await fetchCanvas(session, canvasRef);
    if (maskRef && maskMeta) (l as Layer).mask = { ...maskMeta, canvas: await fetchCanvas(session, maskRef) };
    if (sourceRef && smart) l.smart = { ...smart, source: await fetchCanvas(session, sourceRef) };
    return l as Layer;
  }));
  const activeId = base?.activeId && layers.some((l) => l.id === base.activeId) ? base.activeId : layers[layers.length - 1]?.id ?? null;
  return { id: w.id, name: w.name, width: w.width, height: w.height, ppi: w.ppi, groups: w.groups, layers, activeId, selection: base && base.width === w.width && base.height === w.height ? base.selection : null };
}

// ---------------------------------------------------------------------------
// session

let client: SupabaseClient | null = null;
let channel: RealtimeChannel | null = null;
let unsubscribe: (() => void) | null = null;
let applying = false;
let sendTimer: ReturnType<typeof setTimeout> | undefined;
let lastCursor = 0;

async function connect(session: string, name: string, signedIn: boolean) {
  const cfg = await collabConfig();
  if (!cfg.enabled || !cfg.url || !cfg.key) throw new Error('Collaboration is not set up on this server.');
  const { createClient } = await import('@supabase/supabase-js');
  client ??= createClient(cfg.url, cfg.key, { auth: { persistSession: false }, realtime: { params: { eventsPerSecond: 30 } } });
  const me: Peer = { id: uid(), name: name.trim().slice(0, 40) || 'Guest', color: COLORS[Math.floor(Math.random() * COLORS.length)], signedIn, joinedAt: Date.now() };
  C().set({ session, me, peers: {}, status: 'connecting' });
  channel = client.channel(`compose:${session}`, { config: { broadcast: { self: false }, presence: { key: me.id } } });

  channel.on('presence', { event: 'sync' }, () => {
    const state = channel!.presenceState<Peer>();
    const peers: Record<string, Peer> = {};
    for (const [id, metas] of Object.entries(state)) if (id !== me.id && metas[0]) peers[id] = { ...metas[0], x: C().peers[id]?.x, y: C().peers[id]?.y };
    C().set({ peers });
  });
  channel.on('presence', { event: 'join' }, ({ key, newPresences }) => { if (key !== me.id) toast(`${(newPresences[0] as unknown as Peer)?.name ?? 'Someone'} joined`); });
  channel.on('presence', { event: 'leave' }, ({ key, leftPresences }) => { if (key !== me.id) toast(`${(leftPresences[0] as unknown as Peer)?.name ?? 'Someone'} left`); });
  channel.on('broadcast', { event: 'cursor' }, ({ payload }) => {
    const p = payload as { id: string; x: number; y: number };
    const peer = C().peers[p.id];
    if (peer) C().set({ peers: { ...C().peers, [p.id]: { ...peer, x: p.x, y: p.y } } });
  });
  channel.on('broadcast', { event: 'doc' }, ({ payload }) => void applyRemote(payload as { from: string; label: string; doc: WireDoc }));
  // someone new asked for the current state; the longest-present member answers
  channel.on('broadcast', { event: 'hello' }, () => {
    const others = Object.values(C().peers).filter((p) => p.joinedAt < me.joinedAt);
    if (!others.length) void sendNow('Sync');
  });

  await new Promise<void>((resolve, reject) => {
    channel!.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') { await channel!.track(me); resolve(); }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(new Error('Could not connect to the live session.'));
    });
  });
  C().set({ status: 'live' });

  // send every committed change (not live drags) after a short pause
  unsubscribe = useCompose.subscribe((s, prev) => {
    if (applying || !s.doc || s.doc === prev.doc) return;
    if (s.past === prev.past && s.future === prev.future) return; // a patch, not a history step
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => void sendNow(useCompose.getState().label), 120);
  });
}

async function sendNow(label: string) {
  const s = C().session, d = S().doc, me = C().me;
  if (!s || !d || !channel || !me) return;
  try {
    const doc = await toWire(s, d);
    await channel.send({ type: 'broadcast', event: 'doc', payload: { from: me.name, label, doc } });
  } catch (e) { toast(`Could not share that change: ${e instanceof Error ? e.message : String(e)}`); }
}

let applyQueue = Promise.resolve();
function applyRemote(msg: { from: string; label: string; doc: WireDoc }) {
  applyQueue = applyQueue.then(async () => {
    const s = C().session;
    if (!s) return;
    try {
      const doc = await fromWire(s, msg.doc, S().doc);
      applying = true;
      if (S().doc) S().commit(doc, `${msg.from}: ${msg.label}`); else S().open(doc);
    } catch { toast(`Could not load a change from ${msg.from}.`); }
    finally { applying = false; }
  });
  return applyQueue;
}

/** Starts sharing the open document. Uploads it once so others can open it. */
export async function startSession(name: string): Promise<string> {
  const d = S().doc;
  if (!d) throw new Error('Open a document first.');
  const session = crypto.randomUUID();
  C().set({ status: 'connecting' });
  try {
    await upload(session, 'snapshot.chromalab', await writeProjectFile(d));
    await connect(session, name, !!C().config?.user);
    history.replaceState(null, '', `/compose?collab=${session}`);
    return session;
  } catch (e) { C().set({ status: 'error', session: null }); throw e; }
}

/** Joins from an invite link: opens the shared snapshot, then catches up with live changes. */
export async function joinSession(session: string, name: string) {
  C().set({ status: 'connecting' });
  try {
    const doc = await readProjectFile(await download(session, 'snapshot.chromalab'));
    applying = true; S().open(doc); applying = false;
    await connect(session, name, !!C().config?.user);
    await channel!.send({ type: 'broadcast', event: 'hello', payload: {} });
  } catch (e) { applying = false; C().set({ status: 'error', session: null }); throw e; }
}

export async function leaveSession() {
  clearTimeout(sendTimer);
  unsubscribe?.(); unsubscribe = null;
  if (channel) { await channel.untrack().catch(() => undefined); await client?.removeChannel(channel); }
  channel = null;
  C().set({ session: null, me: null, peers: {}, status: 'idle' });
  if (location.search.includes('collab=')) history.replaceState(null, '', '/compose');
}

/** Shares this person's pointer position (document pixels), about 15 times a second. */
export function sendCursor(x: number, y: number) {
  const me = C().me;
  if (!channel || !me || C().status !== 'live') return;
  const now = performance.now();
  if (now - lastCursor < 66) return;
  lastCursor = now;
  void channel.send({ type: 'broadcast', event: 'cursor', payload: { id: me.id, x: Math.round(x), y: Math.round(y) } });
}

/** A fresh snapshot for people who join later, so they start close to the current state. */
export async function refreshSnapshot() {
  const s = C().session, d = S().doc;
  if (s && d) await upload(s, 'snapshot.chromalab', await writeProjectFile(d)).catch(() => undefined);
}

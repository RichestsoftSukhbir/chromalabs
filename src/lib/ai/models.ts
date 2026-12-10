'use client';

// Main-thread side of the AI models: image preparation, workers and result mapping.
// Everything runs on the device; models download on first use and are cached.

import { resizeMask, type Img, type SoftMask } from '@/lib/vision';
import type { AiReply, AiRequest } from './models.worker';

export type Progress = (percent: number) => void;
type Family = 'sam' | 'depth' | 'inpaint' | 'upscale';
type Job = { resolve: (r: Extract<AiReply, { kind: 'done' }>) => void; reject: (e: Error) => void; progress?: Progress };

const workers = new Map<Family, Worker>();
const jobs = new Map<number, Job>();
let seq = 0;

type Payload<T extends AiRequest['task']> = Omit<Extract<AiRequest, { task: T }>, 'id'>;

function worker(family: Family) {
  let w = workers.get(family);
  if (w) return w;
  w = new Worker(new URL('./models.worker.ts', import.meta.url), { type: 'module', name: `ai-${family}` });
  w.onmessage = (e: MessageEvent<AiReply>) => {
    const m = e.data, job = jobs.get(m.id);
    if (!job) return;
    if (m.kind === 'progress') { job.progress?.(m.progress); return; }
    jobs.delete(m.id);
    if (m.kind === 'error') job.reject(new Error(m.message)); else job.resolve(m);
  };
  w.onerror = (e) => {
    for (const [id, job] of jobs) { job.reject(new Error(e.message || 'The AI model stopped.')); jobs.delete(id); }
    workers.get(family)?.terminate(); workers.delete(family);
  };
  workers.set(family, w);
  return w;
}

function call<T extends AiRequest['task']>(family: Family, req: Payload<T> & { task: T }, transfer: Transferable[] = [], progress?: Progress) {
  return new Promise<Extract<AiReply, { kind: 'done' }>>((resolve, reject) => {
    const id = ++seq;
    jobs.set(id, { resolve, reject, progress });
    worker(family).postMessage({ ...req, id }, transfer);
  });
}

/** Copy of `img` no larger than `edge` on its long side. */
export function scaled(img: Img, edge: number): Img {
  const k = Math.min(1, edge / Math.max(img.width, img.height));
  if (k >= 1) return { data: new Uint8ClampedArray(img.data), width: img.width, height: img.height };
  const src = new OffscreenCanvas(img.width, img.height);
  src.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const dst = new OffscreenCanvas(w, h), g = dst.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  return { data: g.getImageData(0, 0, w, h).data, width: w, height: h };
}

const toSoft = (r: { data?: Uint8Array | Float32Array; width?: number; height?: number }): SoftMask => {
  const src = r.data as Uint8Array, data = new Float32Array(src.length);
  for (let i = 0; i < data.length; i++) data[i] = src[i] / 255;
  return { data, width: r.width!, height: r.height! };
};

// ---------------------------------------------------------------------------
// AI object select (SlimSAM)

const prepared = new Map<string, Promise<void>>();

/** Computes the image embedding once; hovering and clicking afterwards are quick. */
export function prepareObjects(key: string, img: Img, progress?: Progress): Promise<void> {
  let p = prepared.get(key);
  if (p) return p;
  const small = scaled(img, 1024);
  p = call('sam', { task: 'sam-embed', key, data: small.data, width: small.width, height: small.height }, [small.data.buffer], progress).then(() => undefined);
  p.catch(() => prepared.delete(key));
  prepared.set(key, p);
  while (prepared.size > 2) prepared.delete(prepared.keys().next().value!);
  return p;
}

/** Mask for the object under the points (0..1 coordinates). Label 1 adds, 0 excludes. */
export async function objectMask(key: string, points: { x: number; y: number; label: 0 | 1 }[], width: number, height: number): Promise<SoftMask & { score: number }> {
  await prepared.get(key);
  const r = await call('sam', { task: 'sam-decode', key, points });
  return { ...resizeMask(toSoft(r), width, height), score: r.score ?? 0 };
}

// ---------------------------------------------------------------------------
// AI depth (Depth Anything V2 Small)

/** Relative depth at the image's size, 1 = nearest, 0 = farthest. */
export async function estimateDepth(img: Img, progress?: Progress): Promise<SoftMask> {
  const small = scaled(img, 768);
  const r = await call('depth', { task: 'depth', data: small.data, width: small.width, height: small.height }, [small.data.buffer], progress);
  const soft = toSoft(r);
  let lo = 1, hi = 0;
  for (const v of soft.data) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = Math.max(1e-6, hi - lo);
  for (let i = 0; i < soft.data.length; i++) soft.data[i] = (soft.data[i] - lo) / span;
  return resizeMask(soft, img.width, img.height);
}

// ---------------------------------------------------------------------------
// AI upscale (Swin2SR 2x)

/** Doubles the resolution with the AI model. Large inputs are reduced first to keep it practical. */
export async function aiUpscale(img: Img, maxInput = 1280, progress?: Progress): Promise<Img> {
  const src = scaled(img, maxInput);
  const r = await call('upscale', { task: 'upscale', data: src.data, width: src.width, height: src.height }, [src.data.buffer], progress);
  return { data: new Uint8ClampedArray((r.data as Uint8Array).buffer), width: r.width!, height: r.height! };
}

// ---------------------------------------------------------------------------
// AI remove (LaMa)

/**
 * Fills `hole` (1 = remove) with generated content. The area around the hole is cut out
 * with enough context, run at the model's 512 px size, and blended back at full resolution.
 */
export async function aiInpaint(img: Img, hole: Uint8Array, progress?: Progress): Promise<Uint8ClampedArray> {
  // each separate target gets its own tight crop, so several small objects are filled at full detail
  let cur = img;
  for (const part of holeRegions(hole, img.width, img.height)) {
    const out = await inpaintRegion(cur, part, progress);
    cur = { data: out, width: img.width, height: img.height };
  }
  return cur === img ? new Uint8ClampedArray(img.data) : cur.data;
}

/** Splits a hole mask into separate targets. Strokes close together count as one target. */
export function holeRegions(hole: Uint8Array, W: number, H: number): Uint8Array[] {
  const cell = Math.max(4, Math.round(Math.max(W, H) / 256));
  const gw = Math.ceil(W / cell), gh = Math.ceil(H / cell), grid = new Uint8Array(gw * gh);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (hole[y * W + x]) grid[Math.floor(y / cell) * gw + Math.floor(x / cell)] = 1;
  // grow by a few cells so the pieces of one object stay together
  const grow = 3, near = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (grid[y * gw + x])
    for (let dy = -grow; dy <= grow; dy++) for (let dx = -grow; dx <= grow; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < gw && yy < gh) near[yy * gw + xx] = 1;
    }
  const label = new Int32Array(gw * gh).fill(-1);
  let n = 0;
  for (let i = 0; i < near.length; i++) {
    if (!near[i] || label[i] >= 0) continue;
    const stack = [i]; label[i] = n;
    while (stack.length) {
      const j = stack.pop()!, x = j % gw, y = (j / gw) | 0;
      for (const k of [x > 0 ? j - 1 : -1, x < gw - 1 ? j + 1 : -1, y > 0 ? j - gw : -1, y < gh - 1 ? j + gw : -1])
        if (k >= 0 && near[k] && label[k] < 0) { label[k] = n; stack.push(k); }
    }
    n++;
  }
  if (n <= 1) return [hole];
  const parts = Array.from({ length: n }, () => new Uint8Array(W * H));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (hole[i]) parts[label[Math.floor(y / cell) * gw + Math.floor(x / cell)]][i] = 1;
  }
  return parts;
}

async function inpaintRegion(img: Img, hole: Uint8Array, progress?: Progress): Promise<Uint8ClampedArray> {
  const { width: W, height: H } = img;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (hole[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return new Uint8ClampedArray(img.data);
  // square crop around the hole with context on every side
  const side = Math.min(Math.max(W, H), Math.max(x1 - x0, y1 - y0) * 2 + 64, Math.max(W, H));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const sx = Math.round(Math.max(0, Math.min(W - Math.min(side, W), cx - side / 2)));
  const sy = Math.round(Math.max(0, Math.min(H - Math.min(side, H), cy - side / 2)));
  const cw = Math.min(side, W), ch = Math.min(side, H);

  const full = new OffscreenCanvas(W, H);
  full.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), W, H), 0, 0);
  const box = new OffscreenCanvas(512, 512), bg = box.getContext('2d', { willReadFrequently: true })!;
  bg.imageSmoothingQuality = 'high';
  bg.drawImage(full, sx, sy, cw, ch, 0, 0, 512, 512);
  const px = bg.getImageData(0, 0, 512, 512).data;
  const image = new Float32Array(3 * 512 * 512), mask = new Float32Array(512 * 512);
  for (let i = 0; i < 512 * 512; i++) {
    image[i] = px[i * 4] / 255; image[i + 262144] = px[i * 4 + 1] / 255; image[i + 524288] = px[i * 4 + 2] / 255;
  }
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    // a hole pixel anywhere in the source cell marks the model pixel, dilated by one
    const gx = sx + Math.floor((x * cw) / 512), gy = sy + Math.floor((y * ch) / 512);
    let on = 0;
    for (let dy = -1; dy <= 1 && !on; dy++) for (let dx = -1; dx <= 1 && !on; dx++) {
      const qx = Math.min(W - 1, Math.max(0, gx + Math.round(dx * cw / 512))), qy = Math.min(H - 1, Math.max(0, gy + Math.round(dy * ch / 512)));
      on = hole[qy * W + qx];
    }
    mask[y * 512 + x] = on ? 1 : 0;
  }
  for (let i = 0; i < mask.length; i++) if (mask[i]) image[i] = image[i + 262144] = image[i + 524288] = 0;
  const r = await call('inpaint', { task: 'inpaint', image, mask }, [image.buffer, mask.buffer], progress);
  const rgb = r.data as Float32Array;
  const outPx = new Uint8ClampedArray(512 * 512 * 4);
  for (let i = 0; i < 512 * 512; i++) {
    outPx[i * 4] = rgb[i]; outPx[i * 4 + 1] = rgb[i + 262144]; outPx[i * 4 + 2] = rgb[i + 524288]; outPx[i * 4 + 3] = 255;
  }
  const filled = new OffscreenCanvas(512, 512);
  filled.getContext('2d')!.putImageData(new ImageData(outPx, 512, 512), 0, 0);
  const back = new OffscreenCanvas(cw, ch), gb = back.getContext('2d', { willReadFrequently: true })!;
  gb.imageSmoothingQuality = 'high';
  gb.drawImage(filled, 0, 0, cw, ch);
  const patch = gb.getImageData(0, 0, cw, ch).data;
  // soft edge so the fill meets the original without a seam
  const soft = feather(hole, W, H, sx, sy, cw, ch, Math.max(2, Math.round(cw / 256)));
  const out = new Uint8ClampedArray(img.data);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const a = soft[y * cw + x];
    if (!a) continue;
    const o = ((sy + y) * W + sx + x) * 4, p = (y * cw + x) * 4;
    for (let c = 0; c < 3; c++) out[o + c] = out[o + c] + (patch[p + c] - out[o + c]) * a;
    out[o + 3] = Math.max(out[o + 3], 255 * a);
  }
  return out;
}

/** Hole mask inside the crop, grown and softened by about `r` pixels, using the canvas blur. */
function feather(hole: Uint8Array, W: number, _H: number, sx: number, sy: number, cw: number, ch: number, r: number) {
  const m = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (hole[(sy + y) * W + sx + x]) m[(y * cw + x) * 4 + 3] = 255;
  const src = new OffscreenCanvas(cw, ch);
  src.getContext('2d')!.putImageData(new ImageData(m, cw, ch), 0, 0);
  const dst = new OffscreenCanvas(cw, ch), g = dst.getContext('2d', { willReadFrequently: true })!;
  g.filter = `blur(${r}px)`;
  g.drawImage(src, 0, 0);
  const a = g.getImageData(0, 0, cw, ch).data, out = new Float32Array(cw * ch);
  // doubling the blurred alpha grows the edge outwards, so the original hole stays fully filled
  for (let i = 0; i < out.length; i++) out[i] = m[i * 4 + 3] ? 1 : Math.min(1, (a[i * 4 + 3] / 255) * 2);
  return out;
}

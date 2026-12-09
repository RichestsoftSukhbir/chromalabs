// Selections are coverage bytes at document size. Every operation returns a new selection.

import { boxBlur } from '@/lib/vision';
import { ctx2d, makeCanvas, type Selection } from './doc';

export type SelectMode = 'new' | 'add' | 'subtract' | 'intersect';
export type Pt = { x: number; y: number };

export const emptySel = (w: number, h: number): Selection => ({ data: new Uint8Array(w * h), width: w, height: h });
export function allSel(w: number, h: number): Selection { const s = emptySel(w, h); s.data.fill(255); return s; }

/** Rasterises a path drawn by `draw` into a selection, antialiased. */
export function selFromPath(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Selection {
  const c = makeCanvas(w, h), g = ctx2d(c);
  g.fillStyle = '#fff';
  g.beginPath(); draw(g); g.fill('evenodd');
  const px = g.getImageData(0, 0, w, h).data;
  const s = emptySel(w, h);
  for (let i = 0; i < w * h; i++) s.data[i] = px[i * 4 + 3];
  return s;
}
export const rectSel = (w: number, h: number, r: { x: number; y: number; w: number; h: number }) => selFromPath(w, h, (g) => g.rect(r.x, r.y, r.w, r.h));
export const ellipseSel = (w: number, h: number, r: { x: number; y: number; w: number; h: number }) =>
  selFromPath(w, h, (g) => g.ellipse(r.x + r.w / 2, r.y + r.h / 2, Math.abs(r.w / 2), Math.abs(r.h / 2), 0, 0, Math.PI * 2));
export const polySel = (w: number, h: number, pts: Pt[]) => selFromPath(w, h, (g) => { pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); });

export function fromFloat(m: Float32Array, w: number, h: number): Selection {
  const s = emptySel(w, h);
  for (let i = 0; i < w * h; i++) s.data[i] = Math.round(Math.max(0, Math.min(1, m[i])) * 255);
  return s;
}

export function combine(prev: Selection | null, next: Selection, mode: SelectMode): Selection | null {
  if (mode === 'new') return isEmpty(next) ? null : next;
  if (!prev) return mode === 'add' ? next : null;
  const out = emptySel(next.width, next.height);
  for (let i = 0; i < out.data.length; i++) {
    const a = prev.data[i], b = next.data[i];
    out.data[i] = mode === 'add' ? Math.max(a, b) : mode === 'subtract' ? Math.max(0, a - b) : Math.min(a, b);
  }
  return isEmpty(out) ? null : out;
}

export function isEmpty(s: Selection) {
  for (let i = 0; i < s.data.length; i++) if (s.data[i] > 0) return false;
  return true;
}

export function invert(s: Selection | null, w: number, h: number): Selection | null {
  if (!s) return allSel(w, h);
  const out = emptySel(w, h);
  for (let i = 0; i < out.data.length; i++) out.data[i] = 255 - s.data[i];
  return isEmpty(out) ? null : out;
}

function plane(s: Selection) { const p = new Float32Array(s.data.length); for (let i = 0; i < p.length; i++) p[i] = s.data[i] / 255; return p; }
function fromPlane(p: Float32Array, w: number, h: number, map: (v: number) => number = (v) => v) {
  const s = emptySel(w, h);
  for (let i = 0; i < p.length; i++) s.data[i] = Math.round(Math.max(0, Math.min(1, map(p[i]))) * 255);
  return s;
}

export function feather(s: Selection, radius: number): Selection {
  if (radius <= 0) return s;
  const r = Math.max(1, Math.round(radius / 1.7));
  let p: Float32Array = plane(s);
  p = boxBlur(boxBlur(boxBlur(p, s.width, s.height, r), s.width, s.height, r), s.width, s.height, r);
  return fromPlane(p, s.width, s.height);
}

/** Grow (positive) or shrink (negative) the hard edge by `px`. */
export function expand(s: Selection, px: number): Selection {
  if (!px) return s;
  const r = Math.abs(Math.round(px));
  const p = plane(s);
  if (px < 0) for (let i = 0; i < p.length; i++) p[i] = 1 - p[i];
  const b = boxBlur(p, s.width, s.height, r);
  return fromPlane(b, s.width, s.height, (v) => (px > 0 ? (v > 0.02 ? 1 : 0) : v > 0.02 ? 0 : 1));
}

export function border(s: Selection, px: number): Selection {
  const outer = expand(s, px / 2), inner = expand(s, -px / 2);
  const out = emptySel(s.width, s.height);
  for (let i = 0; i < out.data.length; i++) out.data[i] = Math.max(0, outer.data[i] - inner.data[i]);
  return feather(out, 1);
}

export function smooth(s: Selection, radius: number): Selection {
  const p = boxBlur(boxBlur(plane(s), s.width, s.height, Math.max(1, radius)), s.width, s.height, Math.max(1, radius));
  return fromPlane(p, s.width, s.height, (v) => (v >= 0.5 ? 1 : 0));
}

export function bounds(s: Selection) {
  let x0 = s.width, y0 = s.height, x1 = -1, y1 = -1;
  for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) if (s.data[y * s.width + x] > 0) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const canvasCache = new WeakMap<Selection, HTMLCanvasElement>();
/** Selection as an alpha canvas, for clipping with destination-in. */
export function selCanvas(s: Selection): HTMLCanvasElement {
  let c = canvasCache.get(s);
  if (c) return c;
  c = makeCanvas(s.width, s.height);
  const img = new ImageData(s.width, s.height);
  for (let i = 0; i < s.data.length; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = s.data[i]; }
  ctx2d(c).putImageData(img, 0, 0);
  canvasCache.set(s, c);
  return c;
}

/**
 * Outline segments for marching ants, traced on a reduced grid with marching squares.
 * Returns flat [x0, y0, x1, y1, ...] in document pixels.
 */
const edgeCache = new WeakMap<Selection, Float32Array>();
export function outline(s: Selection): Float32Array {
  const hit = edgeCache.get(s);
  if (hit) return hit;
  const k = Math.max(1, Math.ceil(Math.max(s.width, s.height) / 1400));
  const w = Math.ceil(s.width / k), h = Math.ceil(s.height / k);
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && s.data[Math.min(s.height - 1, y * k) * s.width + Math.min(s.width - 1, x * k)] >= 128;
  const segs: number[] = [];
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
    const a = on(x, y);
    // edges between this cell and its left/top neighbours
    if (a !== on(x - 1, y)) segs.push(x * k, y * k, x * k, (y + 1) * k);
    if (a !== on(x, y - 1)) segs.push(x * k, y * k, (x + 1) * k, y * k);
  }
  const out = Float32Array.from(segs);
  edgeCache.set(s, out);
  return out;
}

/** Magic wand: pixels within `tolerance` of the seed colour, optionally only those connected to it. */
export function wand(px: Uint8ClampedArray, w: number, h: number, sx: number, sy: number, tolerance: number, contiguous: boolean): Selection {
  const s = emptySel(w, h);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return s;
  const o = (sy * w + sx) * 4;
  const r0 = px[o], g0 = px[o + 1], b0 = px[o + 2], a0 = px[o + 3];
  const near = (i: number) => {
    const p = i * 4;
    return Math.max(Math.abs(px[p] - r0), Math.abs(px[p + 1] - g0), Math.abs(px[p + 2] - b0), Math.abs(px[p + 3] - a0)) <= tolerance;
  };
  if (!contiguous) { for (let i = 0; i < w * h; i++) if (near(i)) s.data[i] = 255; return s; }
  const stack = [sy * w + sx];
  s.data[sy * w + sx] = 255;
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w, y = (p - x) / w;
    const visit = (q: number) => { if (!s.data[q] && near(q)) { s.data[q] = 255; stack.push(q); } };
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (y > 0) visit(p - w);
    if (y < h - 1) visit(p + w);
  }
  return s;
}

/**
 * Quick selection: grows from the brushed pixels into connected pixels whose colour
 * is close to what was brushed, stopping at strong edges and at a distance limit.
 */
export function quickSelect(px: Uint8ClampedArray, w: number, h: number, seeds: Pt[], radius: number): Selection {
  const s = emptySel(w, h);
  if (!seeds.length) return s;
  let r = 0, g = 0, b = 0, n = 0;
  const seedIdx: number[] = [];
  for (const p of seeds) {
    const R = Math.max(1, Math.round(radius));
    for (let dy = -R; dy <= R; dy += Math.max(1, R >> 2)) for (let dx = -R; dx <= R; dx += Math.max(1, R >> 2)) {
      if (dx * dx + dy * dy > R * R) continue;
      const x = Math.round(p.x + dx), y = Math.round(p.y + dy);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = y * w + x;
      r += px[i * 4]; g += px[i * 4 + 1]; b += px[i * 4 + 2]; n++;
      seedIdx.push(i);
    }
  }
  if (!n) return s;
  r /= n; g /= n; b /= n;
  let spread = 0;
  for (const i of seedIdx) spread += Math.hypot(px[i * 4] - r, px[i * 4 + 1] - g, px[i * 4 + 2] - b);
  const tol = Math.max(28, Math.min(90, (spread / seedIdx.length) * 2.2 + 22));
  const limit = Math.max(radius * 6, 60);
  const cx = seeds.reduce((a, p) => a + p.x, 0) / seeds.length, cy = seeds.reduce((a, p) => a + p.y, 0) / seeds.length;
  const reach = limit + Math.max(...seeds.map((p) => Math.hypot(p.x - cx, p.y - cy)));
  const stack = [...new Set(seedIdx)];
  for (const i of stack) s.data[i] = 255;
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w, y = (p - x) / w;
    const visit = (q: number) => {
      if (s.data[q]) return;
      const qx = q % w, qy = (q - qx) / w;
      if (Math.hypot(qx - cx, qy - cy) > reach) return;
      const d = Math.hypot(px[q * 4] - r, px[q * 4 + 1] - g, px[q * 4 + 2] - b);
      const step = Math.hypot(px[q * 4] - px[p * 4], px[q * 4 + 1] - px[p * 4 + 1], px[q * 4 + 2] - px[p * 4 + 2]);
      if (d > tol || step > tol * 0.6) return;
      s.data[q] = 255; stack.push(q);
    };
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (y > 0) visit(p - w);
    if (y < h - 1) visit(p + w);
  }
  return smooth(s, 1);
}

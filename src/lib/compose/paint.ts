// Brush engine: soft round dabs into a stroke buffer, plus the pixel tools
// (blur, sharpen, smudge, dodge, burn, sponge) that edit a working copy directly.

import { boxBlur } from '@/lib/vision';
import { hexToRgb } from './adjust';
import { ctx2d, makeCanvas, type Selection } from './doc';

export type BrushTip = 'round' | 'square';
export type Brush = { size: number; hardness: number; opacity: number; flow: number; tip?: BrushTip; spacing?: number };

const stamps = new Map<string, HTMLCanvasElement>();
/** A round dab of `color`, alpha falling from `hardness` to the edge. */
export function stamp(size: number, hardness: number, color: string, aliased = false, tip: BrushTip = 'round'): HTMLCanvasElement {
  const d = Math.max(1, Math.round(size));
  const key = `${d}|${Math.round(hardness)}|${color}|${aliased}|${tip}`;
  const hit = stamps.get(key);
  if (hit) return hit;
  const c = makeCanvas(d, d), g = ctx2d(c);
  const r = d / 2;
  if (tip === 'square') {
    g.fillStyle = color;
    g.fillRect(0, 0, d, d);
    if (!aliased && hardness < 100) {
      const fade = (1 - hardness / 100) / 2;
      g.globalCompositeOperation = 'destination-in';
      for (const [x, y] of [[d, 0], [0, d]]) {
        const grad = g.createLinearGradient(0, 0, x, y);
        grad.addColorStop(0, 'transparent');
        grad.addColorStop(fade, 'white');
        grad.addColorStop(1 - fade, 'white');
        grad.addColorStop(1, 'transparent');
        g.fillStyle = grad;
        g.fillRect(0, 0, d, d);
      }
    }
  } else if (aliased) {
    // hard pixel edge, written straight into the pixels so large pencils stay quick
    const [R, G, B] = hexToRgb(color);
    const img = g.createImageData(d, d), px = img.data;
    for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) {
      if ((x + 0.5 - r) ** 2 + (y + 0.5 - r) ** 2 > r * r) continue;
      const o = (y * d + x) * 4;
      px[o] = R; px[o + 1] = G; px[o + 2] = B; px[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  } else {
    const [R, G, B] = hexToRgb(color);
    const grad = g.createRadialGradient(r, r, Math.max(0, r * Math.min(0.99, hardness / 100)), r, r, r);
    grad.addColorStop(0, `rgba(${R},${G},${B},1)`);
    grad.addColorStop(1, `rgba(${R},${G},${B},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, d, d);
  }
  // keep at most 64 tips and about 40 megapixels of them; brushes go up to 5000 px
  stamps.set(key, c);
  let pixels = 0;
  for (const t of stamps.values()) pixels += t.width * t.height;
  for (const [k, t] of stamps) {
    if (stamps.size <= 1 || (stamps.size <= 64 && pixels <= 40_000_000)) break;
    if (k === key) continue;
    pixels -= t.width * t.height;
    stamps.delete(k);
  }
  return c;
}

/** Dab positions along a segment at the brush spacing. Keeps leftover distance between calls. */
export class Spacer {
  private last: { x: number; y: number } | null = null;
  private carry = 0;
  constructor(private spacing: number) {}
  points(x: number, y: number): { x: number; y: number }[] {
    if (!this.last) { this.last = { x, y }; return [{ x, y }]; }
    const out: { x: number; y: number }[] = [];
    const dx = x - this.last.x, dy = y - this.last.y, d = Math.hypot(dx, dy);
    let t = this.spacing - this.carry;
    while (t <= d) { out.push({ x: this.last.x + dx * t / d, y: this.last.y + dy * t / d }); t += this.spacing; }
    this.carry = d - (t - this.spacing);
    this.last = { x, y };
    return out;
  }
}

/** A stroke accumulates dabs in its own buffer; the layer is untouched until commit. */
export class StrokeBuffer {
  readonly buffer: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private spacer: Spacer;
  dirty = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  constructor(readonly x: number, readonly y: number, w: number, h: number, readonly brush: Brush, readonly color: string, readonly aliased = false) {
    this.buffer = makeCanvas(w, h);
    this.g = ctx2d(this.buffer);
    this.spacer = new Spacer(Math.max(1, brush.size * (brush.spacing ?? (aliased ? 10 : 12)) / 100));
  }
  private mark(x: number, y: number, r: number) {
    this.dirty.x0 = Math.min(this.dirty.x0, x - r); this.dirty.y0 = Math.min(this.dirty.y0, y - r);
    this.dirty.x1 = Math.max(this.dirty.x1, x + r); this.dirty.y1 = Math.max(this.dirty.y1, y + r);
  }
  /** Paint toward a document point. */
  to(px: number, py: number) {
    const s = stamp(this.brush.size, this.brush.hardness, this.color, this.aliased, this.brush.tip);
    const r = s.width / 2;
    this.g.globalAlpha = this.brush.flow / 100;
    for (const p of this.spacer.points(px, py)) {
      this.g.drawImage(s, p.x - this.x - r, p.y - this.y - r);
      this.mark(p.x, p.y, r);
    }
  }
  /** Clone dabs: copies `source` (document space) shifted by (ox, oy). */
  cloneTo(px: number, py: number, source: HTMLCanvasElement, ox: number, oy: number) {
    const s = stamp(this.brush.size, this.brush.hardness, '#ffffff', false, this.brush.tip);
    const d = s.width, r = d / 2;
    const dab = makeCanvas(d, d), dg = ctx2d(dab);
    for (const p of this.spacer.points(px, py)) {
      dg.globalCompositeOperation = 'source-over';
      dg.clearRect(0, 0, d, d);
      dg.drawImage(source, -(p.x + ox - r), -(p.y + oy - r));
      dg.globalCompositeOperation = 'destination-in';
      dg.drawImage(s, 0, 0);
      this.g.globalAlpha = this.brush.flow / 100;
      this.g.drawImage(dab, p.x - this.x - r, p.y - this.y - r);
      this.mark(p.x, p.y, r);
    }
  }
}

/** Applies a selection to a canvas positioned at (x, y) in the document. */
export function clipToSelection(c: HTMLCanvasElement, x: number, y: number, sel: Selection | null, selCanvas: (s: Selection) => HTMLCanvasElement) {
  if (!sel) return;
  const g = ctx2d(c);
  g.save();
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(selCanvas(sel), -x, -y);
  g.restore();
}

/** Healing: keep the source texture, take the low-frequency colour from around the stroke. */
export function heal(dst: Uint8ClampedArray, src: Uint8ClampedArray, cover: Uint8ClampedArray, w: number, h: number, radius: number): Uint8ClampedArray {
  const n = w * h;
  const m = new Float32Array(n);
  for (let i = 0; i < n; i++) m[i] = cover[i] / 255;
  const grown = boxBlur(m, w, h, Math.max(2, Math.round(radius * 0.4)));
  const ring = new Float32Array(n);
  for (let i = 0; i < n; i++) ring[i] = m[i] < 0.05 && grown[i] > 0.005 ? 1 : 0;
  const r = Math.max(3, Math.round(radius));
  const wsum = boxBlur(boxBlur(ring, w, h, r), w, h, r);
  const out = new Uint8ClampedArray(dst);
  for (let c = 0; c < 3; c++) {
    const diff = new Float32Array(n);
    for (let i = 0; i < n; i++) diff[i] = ring[i] ? dst[i * 4 + c] - src[i * 4 + c] : 0;
    const d = boxBlur(boxBlur(diff, w, h, r), w, h, r);
    for (let i = 0; i < n; i++) {
      if (m[i] <= 0) continue;
      const corr = wsum[i] > 1e-4 ? d[i] / wsum[i] : 0;
      const healed = src[i * 4 + c] + corr;
      out[i * 4 + c] = dst[i * 4 + c] + (healed - dst[i * 4 + c]) * m[i];
    }
  }
  return out;
}

export type PixelToolId = 'blur' | 'sharpen' | 'smudge' | 'dodge' | 'burn' | 'sponge';
export type ToneRange = 'shadows' | 'midtones' | 'highlights';

/** A working copy of a layer that pixel tools edit in place, dab by dab. */
export class PixelWork {
  readonly canvas: HTMLCanvasElement;
  private img: ImageData;
  private g: CanvasRenderingContext2D;
  private spacer: Spacer;
  private pickup: Float32Array | null = null;
  constructor(src: HTMLCanvasElement, readonly x: number, readonly y: number, readonly brush: Brush,
    readonly tool: PixelToolId, readonly opts: { range: ToneRange; saturate: boolean; sel: Selection | null }) {
    this.canvas = makeCanvas(src.width, src.height);
    this.g = ctx2d(this.canvas);
    this.g.drawImage(src, 0, 0);
    this.img = this.g.getImageData(0, 0, src.width, src.height);
    this.spacer = new Spacer(Math.max(1, brush.size * 0.2));
  }
  to(px: number, py: number) {
    for (const p of this.spacer.points(px, py)) this.dab(p.x - this.x, p.y - this.y);
  }
  private dab(cx: number, cy: number) {
    const { width: W, height: H, data } = this.img;
    const r = Math.max(1, this.brush.size / 2), hard = this.brush.hardness / 100;
    const x0 = Math.max(1, Math.floor(cx - r)), y0 = Math.max(1, Math.floor(cy - r));
    const x1 = Math.min(W - 2, Math.ceil(cx + r)), y1 = Math.min(H - 2, Math.ceil(cy + r));
    if (x1 < x0 || y1 < y0) return;
    const strength = this.brush.flow / 100;
    const copy = this.tool === 'blur' || this.tool === 'sharpen' ? data.slice() : data;
    const sel = this.opts.sel;
    const size = 2 * Math.ceil(r) + 1;
    if (this.tool === 'smudge' && !this.pickup) {
      this.pickup = new Float32Array(size * size * 4);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const sx = Math.min(W - 1, Math.max(0, Math.round(cx - Math.ceil(r) + x))), sy = Math.min(H - 1, Math.max(0, Math.round(cy - Math.ceil(r) + y)));
        for (let c = 0; c < 4; c++) this.pickup[(y * size + x) * 4 + c] = data[(sy * W + sx) * 4 + c];
      }
    }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
      if (d > 1) continue;
      let w = d <= hard ? 1 : 1 - (d - hard) / Math.max(1e-3, 1 - hard);
      w *= strength;
      if (sel) { const sx = x + this.x, sy = y + this.y; w *= sx >= 0 && sy >= 0 && sx < sel.width && sy < sel.height ? sel.data[sy * sel.width + sx] / 255 : 0; }
      if (w <= 0) continue;
      const i = (y * W + x) * 4;
      if (this.tool === 'blur' || this.tool === 'sharpen') {
        for (let c = 0; c < 3; c++) {
          let s = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += copy[((y + dy) * W + x + dx) * 4 + c];
          const avg = s / 9, v = copy[i + c];
          data[i + c] = this.tool === 'blur' ? v + (avg - v) * w : v + (v - avg) * w * 0.8;
        }
      } else if (this.tool === 'smudge' && this.pickup) {
        const px = Math.round(x - cx + Math.ceil(r)), py = Math.round(y - cy + Math.ceil(r));
        if (px < 0 || py < 0 || px >= size || py >= size) continue;
        const k = (py * size + px) * 4;
        for (let c = 0; c < 4; c++) {
          const cur = data[i + c], carried = this.pickup[k + c];
          data[i + c] = cur + (carried - cur) * w;
          this.pickup[k + c] = carried + (data[i + c] - carried) * 0.2;
        }
      } else {
        const r0 = data[i], g0 = data[i + 1], b0 = data[i + 2];
        const lum = (0.299 * r0 + 0.587 * g0 + 0.114 * b0) / 255;
        if (this.tool === 'sponge') {
          const y = lum * 255, k = this.opts.saturate ? 1 + w * 0.25 : 1 - w * 0.25;
          data[i] = y + (r0 - y) * k; data[i + 1] = y + (g0 - y) * k; data[i + 2] = y + (b0 - y) * k;
        } else {
          const range = this.opts.range === 'shadows' ? Math.max(0, 1 - lum * 2) ** 0.7 : this.opts.range === 'highlights' ? Math.max(0, lum * 2 - 1) ** 0.7 : 1 - Math.abs(lum * 2 - 1) ** 2;
          const k = w * range * 0.18;
          for (let c = 0; c < 3; c++) data[i + c] = this.tool === 'dodge' ? data[i + c] + (255 - data[i + c]) * k : data[i + c] * (1 - k);
        }
      }
    }
    this.g.putImageData(this.img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }
}

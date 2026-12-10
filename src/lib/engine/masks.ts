// Rasterises brush strokes into mask textures. Each mask owns one channel of two RGBA textures.
// Brush masks store coverage; gradient and range masks store the amount erased from them.

import type { Mask, Stroke } from '@/lib/recipe/recipe';

const LONG_EDGE = 1024;

export function maskRasterSize(srcW: number, srcH: number): [number, number] {
  const k = LONG_EDGE / Math.max(srcW, srcH);
  return [Math.max(1, Math.round(srcW * Math.min(1, k * 1))), Math.max(1, Math.round(srcH * Math.min(1, k * 1)))];
}

/** Paints strokes into a 2D context; dabs spaced along each path, soft edges from feather. */
export function paintStrokes(g: CanvasRenderingContext2D, strokes: Stroke[], w: number, h: number, mode: 'coverage' | 'erase') {
  const long = Math.max(w, h);
  for (const st of strokes) {
    if (mode === 'erase' && !st.erase) continue;
    g.globalCompositeOperation = mode === 'coverage' && st.erase ? 'destination-out' : 'source-over';
    const r = Math.max(1, st.size * long);
    const inner = r * (1 - st.feather / 100);
    const alpha = st.flow / 100;
    const spacing = Math.max(1, r * 0.25);
    let px = st.pts[0] * w, py = st.pts[1] * h;
    const dab = (x: number, y: number) => {
      const grad = g.createRadialGradient(x, y, Math.max(0, inner), x, y, r);
      grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    };
    dab(px, py);
    for (let i = 2; i < st.pts.length; i += 2) {
      const x = st.pts[i] * w, y = st.pts[i + 1] * h;
      const d = Math.hypot(x - px, y - py);
      const n = Math.floor(d / spacing);
      for (let k = 1; k <= n; k++) dab(px + ((x - px) * k) / n, py + ((y - py) * k) / n);
      if (n === 0) continue;
      px = x; py = y;
    }
  }
  g.globalCompositeOperation = 'source-over';
}

/** Upsamples a stored coverage raster smoothly into the mask canvas. */
function drawRaster(g: CanvasRenderingContext2D, r: NonNullable<Mask['raster']>, w: number, h: number) {
  const bytes = decodeCoverage(r.data, r.w * r.h);
  const small = document.createElement('canvas');
  small.width = r.w; small.height = r.h;
  const img = new ImageData(r.w, r.h);
  for (let i = 0; i < r.w * r.h; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = bytes[i]; }
  small.getContext('2d')!.putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(small, 0, 0, w, h);
}

export function encodeCoverage(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function decodeCoverage(data: string, n: number): Uint8Array {
  const s = atob(data), out = new Uint8Array(n);
  for (let i = 0; i < n && i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export class MaskRasterizer {
  private keys: string[] = [];
  private size: [number, number] = [0, 0];
  private canvas: HTMLCanvasElement | null = null;
  private channels: Uint8ClampedArray[] = [];

  reset() { this.keys = []; this.size = [0, 0]; this.channels = []; }

  /** Returns packed RGBA data when anything changed, otherwise null. */
  update(masks: Mask[], srcW: number, srcH: number): { w: number; h: number; data: [Uint8Array, Uint8Array] } | null {
    if (typeof document === 'undefined') return null;
    const [w, h] = maskRasterSize(srcW, srcH);
    const sizeChanged = w !== this.size[0] || h !== this.size[1];
    const keys = masks.map((m) => `${m.kind}|${m.raster?.id ?? ''}|${JSON.stringify(m.strokes)}`);
    if (!sizeChanged && keys.length === this.keys.length && keys.every((k, i) => k === this.keys[i])) return null;
    this.size = [w, h];
    if (!this.canvas) this.canvas = document.createElement('canvas');
    const c = this.canvas;
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    const channels: Uint8ClampedArray[] = [];
    for (let i = 0; i < 8; i++) {
      const m = masks[i];
      if (!m) { channels.push(new Uint8ClampedArray(w * h)); continue; }
      if (!sizeChanged && keys[i] === this.keys[i] && this.channels[i]) { channels.push(this.channels[i]); continue; }
      g.clearRect(0, 0, w, h);
      if (m.raster) drawRaster(g, m.raster, w, h);
      paintStrokes(g, m.strokes, w, h, m.kind === 'brush' || m.raster ? 'coverage' : 'erase');
      const img = g.getImageData(0, 0, w, h).data;
      const ch = new Uint8ClampedArray(w * h);
      for (let p = 0; p < w * h; p++) ch[p] = img[p * 4 + 3];
      channels.push(ch);
    }
    this.channels = channels;
    this.keys = keys;
    const a = new Uint8Array(w * h * 4), b = new Uint8Array(w * h * 4);
    for (let p = 0; p < w * h; p++) {
      for (let k = 0; k < 4; k++) { a[p * 4 + k] = channels[k][p]; b[p * 4 + k] = channels[k + 4][p]; }
    }
    return { w, h, data: [a, b] };
  }
}

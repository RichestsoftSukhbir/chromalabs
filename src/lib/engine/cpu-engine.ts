// Basic engine for browsers without WebGL 2. Runs on the processor with the same maths as
// the shader for the Basic panel: profile, white balance, exposure, tone (highlights, shadows,
// whites, blacks, contrast), tone curves, vibrance and saturation, plus crop, quarter turns
// and flips. Masks, effects, detail, lens and geometry corrections need WebGL 2.

import { buildToneLUT } from './curves';
import type { DrawOptions, Histogram, ImageSource, View } from './engine';
import { frameSize, outputSize, type Recipe } from '@/lib/recipe/recipe';

const PROFILE: Record<string, [number, number]> = {
  color: [1, 0], vivid: [1.22, 10], neutral: [0.9, -14], portrait: [0.94, -6], landscape: [1.15, 8], flat: [0.82, -38], monochrome: [1, 4],
};
const LR = 0.2126, LG = 0.7152, LB = 0.0722;
const TO_LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const toSrgb = (c: number) => (c <= 0 ? 0 : c < 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** What the basic engine can and cannot do, for the notice shown in Develop. */
export const BASIC_MODE_NOTE = 'White balance, exposure, tone, presence, profiles, curves and crop work. Masks, effects, detail, color mixer and lens corrections need graphics acceleration (WebGL 2).';

type Params = {
  gain: [number, number, number]; hi: number; sh: number; wh: number; bl: number; ct: number;
  lut: Uint8Array; vib: number; sat: number; profSat: number; mono: boolean;
};

function params(r: Recipe): Params {
  const temp = r.temp / 100, tint = r.tint / 100;
  const g = [1 + 0.4 * temp, 1 - 0.3 * tint, 1 - 0.4 * temp];
  const n = g[0] * LR + g[1] * LG + g[2] * LB, ex = 2 ** r.exposure;
  const [psat, pcon] = PROFILE[r.profile] ?? [1, 0];
  const pa = r.profileAmount / 100;
  const par = { highlights: r.pcHighlights, lights: r.pcLights, darks: r.pcDarks, shadows: r.pcShadows, split1: r.pcSplit1, split2: r.pcSplit2, split3: r.pcSplit3 };
  return {
    gain: [(g[0] / n) * ex, (g[1] / n) * ex, (g[2] / n) * ex],
    hi: r.highlights / 100, sh: r.shadows / 100, wh: r.whites / 100, bl: r.blacks / 100, ct: (r.contrast + pcon * pa) / 100,
    lut: buildToneLUT(r.curves, par), vib: r.vibrance / 100, sat: r.saturation / 100, profSat: 1 + (psat - 1) * pa, mono: r.profile === 'monochrome',
  };
}

/** One pixel through the basic pipeline (mirrors shaders.ts). Writes into out[o..o+2]. */
function shade(p: Params, r0: number, g0: number, b0: number, out: Uint8ClampedArray | Uint8Array, o: number) {
  let r = toSrgb(TO_LIN[r0] * p.gain[0]), g = toSrgb(TO_LIN[g0] * p.gain[1]), b = toSrgb(TO_LIN[b0] * p.gain[2]);
  // toneLum
  const l = r * LR + g * LG + b * LB;
  let l2 = l;
  const hiM = smooth(0.35, 1, l), shM = 1 - smooth(0, 0.6, l);
  l2 += p.hi * 0.28 * hiM * (p.hi < 0 ? l : 1 - Math.min(l, 1));
  l2 += p.sh * 0.32 * shM * (p.sh > 0 ? 1 - l : l + 0.1);
  l2 += p.wh * 0.22 * smooth(0.55, 1, l2);
  l2 += p.bl * 0.16 * (1 - smooth(0, 0.35, l2));
  const lc = Math.max(0, Math.min(1, l2)), sc = lc * lc * (3 - 2 * lc);
  l2 = p.ct >= 0 ? l2 + (sc + (l2 - lc) - l2) * p.ct * 0.85 : l2 + (0.46 + (l2 - 0.46) * 0.55 - l2) * -p.ct;
  const k = (l2 + 0.015) / (l + 0.015);
  r *= k; g *= k; b *= k;
  // curves
  const ri = Math.max(0, Math.min(255, Math.round(r * 255))), gi = Math.max(0, Math.min(255, Math.round(g * 255))), bi = Math.max(0, Math.min(255, Math.round(b * 255)));
  r = p.lut[ri * 4] / 255; g = p.lut[gi * 4 + 1] / 255; b = p.lut[bi * 4 + 2] / 255;
  const lum = r * LR + g * LG + b * LB;
  if (p.mono) { r = g = b = lum; }
  else {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx - mn;
    const amt = p.profSat * (1 + p.vib * (1 - sat) + p.sat);
    r = lum + (r - lum) * amt; g = lum + (g - lum) * amt; b = lum + (b - lum) * amt;
  }
  out[o] = r * 255; out[o + 1] = g * 255; out[o + 2] = b * 255;
}

export class CpuEngine {
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  readonly basic = true;
  readonly maxTex = 16384;
  width = 0; height = 0; outWidth = 0; outHeight = 0;
  private frameW = 0; private frameH = 0;
  private recipe: Recipe | null = null;
  private params: Params | null = null;
  private src: ImageData | null = null;
  private small: ImageData | null = null;
  private cache: { key: string; recipe: Recipe | null; canvas: HTMLCanvasElement } | null = null;

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas) { this.canvas = canvas; }
  get isLost() { return false; }

  setImage(source: ImageSource) {
    this.width = source.width; this.height = source.height;
    const c = document.createElement('canvas');
    c.width = source.width; c.height = source.height;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(source as CanvasImageSource, 0, 0);
    this.src = g.getImageData(0, 0, c.width, c.height);
    // a reduced copy for the live view keeps slider drags responsive
    const k = Math.min(1, 1600 / Math.max(c.width, c.height));
    const s = document.createElement('canvas');
    s.width = Math.max(1, Math.round(c.width * k)); s.height = Math.max(1, Math.round(c.height * k));
    const sg = s.getContext('2d', { willReadFrequently: true })!;
    sg.imageSmoothingQuality = 'high'; sg.drawImage(c, 0, 0, s.width, s.height);
    this.small = sg.getImageData(0, 0, s.width, s.height);
    this.cache = null;
    if (this.recipe) this.setRecipe(this.recipe);
  }

  setRecipe(r: Recipe) {
    this.recipe = r;
    this.params = params(r);
    if (!this.width) return;
    [this.frameW, this.frameH] = frameSize(this.width, this.height, r.crop);
    [this.outWidth, this.outHeight] = outputSize(this.width, this.height, r.crop);
  }

  displaySize(uncropped = false): [number, number] {
    return uncropped ? [this.frameW || this.width, this.frameH || this.height] : [this.outWidth || this.width, this.outHeight || this.height];
  }

  /** Renders a region of the output (in output px) to RGBA bytes. */
  renderRegion(x: number, y: number, w: number, h: number, outW = Math.round(w), outH = Math.round(h), opts: DrawOptions = {}): Uint8Array {
    return this.render(this.src, x, y, w, h, outW, outH, opts);
  }

  private render(src: ImageData | null, x: number, y: number, w: number, h: number, outW: number, outH: number, opts: DrawOptions): Uint8Array {
    const out = new Uint8Array(outW * outH * 4);
    const r = this.recipe, p = this.params;
    if (!src || !r || !p) return out;
    const crop = opts.uncropped ? { x: 0, y: 0, w: 1, h: 1 } : r.crop;
    const [ow, oh] = this.displaySize(!!opts.uncropped);
    const q4 = r.crop.quarter, sw = src.width, sh = src.height, sd = src.data;
    const split = opts.split ?? -1;
    for (let j = 0; j < outH; j++) {
      const vy = (y + ((j + 0.5) * h) / outH) / oh;
      for (let i = 0; i < outW; i++) {
        const vx = (x + ((i + 0.5) * w) / outW) / ow;
        let qx = crop.x + vx * crop.w, qy = crop.y + vy * crop.h;
        if (r.crop.flipH) qx = 1 - qx;
        if (r.crop.flipV) qy = 1 - qy;
        const ux = q4 === 1 ? qy : q4 === 2 ? 1 - qx : q4 === 3 ? 1 - qy : qx;
        const uy = q4 === 1 ? 1 - qx : q4 === 2 ? 1 - qy : q4 === 3 ? qx : qy;
        const sx = Math.min(sw - 1, Math.max(0, Math.floor(ux * sw))), sy = Math.min(sh - 1, Math.max(0, Math.floor(uy * sh)));
        const s = (sy * sw + sx) * 4, o = (j * outW + i) * 4;
        if (opts.bypass || (split >= 0 && vx < split)) { out[o] = sd[s]; out[o + 1] = sd[s + 1]; out[o + 2] = sd[s + 2]; }
        else shade(p, sd[s], sd[s + 1], sd[s + 2], out, o);
        out[o + 3] = 255;
      }
    }
    return out;
  }

  /** The live view, rendered from the reduced copy and cached until something changes. */
  private view(opts: DrawOptions) {
    const [ow, oh] = this.displaySize(!!opts.uncropped);
    const k = Math.min(1, 1600 / Math.max(ow, oh));
    const w = Math.max(1, Math.round(ow * k)), h = Math.max(1, Math.round(oh * k));
    const key = `${w}x${h}|${opts.uncropped ? 1 : 0}|${opts.bypass ? 1 : 0}|${opts.split ?? -1}`;
    if (this.cache && this.cache.key === key && this.cache.recipe === this.recipe) return this.cache.canvas;
    const px = this.render(this.small, 0, 0, ow, oh, w, h, opts);
    const c = this.cache?.canvas ?? document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer), w, h), 0, 0);
    this.cache = { key, recipe: this.recipe, canvas: c };
    return c;
  }

  /** Same contract as the WebGL engine: view.scale maps output px to device px around (cx, cy). */
  draw(view: View, opts: DrawOptions = {}) {
    if (!this.width || !this.recipe) return;
    const c = this.canvas, g = (c as HTMLCanvasElement).getContext('2d') as CanvasRenderingContext2D | null;
    if (!g) return;
    const [vx, vy, vw, vh] = opts.viewport ?? [0, 0, c.width, c.height];
    const top = c.height - vy - vh; // viewports are given bottom-up, as in WebGL
    if (opts.clear !== false) g.clearRect(0, 0, c.width, c.height);
    const [ow, oh] = this.displaySize(!!opts.uncropped);
    const w = ow * view.scale, h = oh * view.scale;
    g.save();
    g.beginPath(); g.rect(vx, top, vw, vh); g.clip();
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.view(opts), vx + view.cx - w / 2, top + view.cy - h / 2, w, h);
    g.restore();
  }

  renderSmall(maxEdge = 320, opts: DrawOptions = {}): { px: Uint8Array; w: number; h: number } {
    const [ow, oh] = this.displaySize(!!opts.uncropped);
    const k = Math.min(1, maxEdge / Math.max(ow, oh));
    const w = Math.max(1, Math.round(ow * k)), h = Math.max(1, Math.round(oh * k));
    return { px: this.render(this.small, 0, 0, ow, oh, w, h, opts), w, h };
  }

  histogram(): (Histogram & { px: Uint8Array; w: number; h: number }) | null {
    if (!this.width) return null;
    const { px, w, h } = this.renderSmall(320);
    const r = new Uint32Array(256), g = new Uint32Array(256), b = new Uint32Array(256), l = new Uint32Array(256);
    let clipLo = 0, clipHi = 0;
    for (let i = 0; i < px.length; i += 4) {
      r[px[i]]++; g[px[i + 1]]++; b[px[i + 2]]++;
      l[Math.round(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2])]++;
      if (px[i] <= 1 && px[i + 1] <= 1 && px[i + 2] <= 1) clipLo++;
      if (px[i] >= 254 || px[i + 1] >= 254 || px[i + 2] >= 254) clipHi++;
    }
    const total = px.length / 4;
    return { r, g, b, l, clipLo: clipLo / total, clipHi: clipHi / total, px, w, h };
  }

  async renderToCanvas(outW: number, outH: number, onProgress?: (p: number) => void): Promise<HTMLCanvasElement> {
    const canvas = document.createElement('canvas');
    canvas.width = outW; canvas.height = outH;
    const g = canvas.getContext('2d')!;
    // in bands so the page stays responsive on large photos
    const band = Math.max(1, Math.floor(2_000_000 / Math.max(1, outW)));
    for (let y = 0; y < outH; y += band) {
      const bh = Math.min(band, outH - y);
      const px = this.render(this.src, 0, (y * this.outHeight) / outH, this.outWidth, (bh * this.outHeight) / outH, outW, bh, {});
      g.putImageData(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer), outW, bh), 0, y);
      onProgress?.(Math.min(1, (y + bh) / outH));
      await new Promise((r) => setTimeout(r, 0));
    }
    return canvas;
  }

  dispose() { this.src = null; this.small = null; this.cache = null; }
}

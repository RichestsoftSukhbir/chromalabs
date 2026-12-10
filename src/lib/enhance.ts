'use client';

// AI image enhancer: automatic light and color, noise reduction, sharpening and an
// optional AI 2x upscale. Runs entirely in the browser.

import { aiUpscale, type Progress } from '@/lib/ai/models';
import { runFilter } from '@/lib/compose/adjust';
import { autoLevels, smoothPreservingEdges, type Img } from '@/lib/vision';

export type EnhanceOptions = { light: boolean; denoise: boolean; sharpen: boolean; upscale: boolean; strength: number };
export const defaultEnhance = (): EnhanceOptions => ({ light: true, denoise: true, sharpen: true, upscale: false, strength: 70 });

/** Levels from the photo's own histogram, a gentle contrast curve and a little vibrance. */
function fixLight(img: Img, k: number): Uint8ClampedArray {
  const lv = autoLevels(img, { perChannel: true, clip: 0.004 });
  const lum = autoLevels(img, { perChannel: false, clip: 0.004 })[0] ?? [0, 255];
  // per-channel levels remove casts; blending toward shared levels keeps strong colors honest
  const ranges = [0, 1, 2].map((c) => {
    const [lo, hi] = lv[c] ?? lum;
    return [lum[0] + (lo - lum[0]) * 0.6, lum[1] + (hi - lum[1]) * 0.6] as [number, number];
  });
  const luts = ranges.map(([lo, hi]) => Uint8ClampedArray.from({ length: 256 }, (_, v) => {
    const t = Math.max(0, Math.min(1, (v - lo) / Math.max(8, hi - lo)));
    const s = t + (t * t * (3 - 2 * t) - t) * 0.35; // soft S-curve
    return v + (s * 255 - v) * k;
  }));
  const d = img.data, out = new Uint8ClampedArray(d.length);
  for (let i = 0; i < d.length; i += 4) {
    let r = luts[0][d[i]], g = luts[1][d[i + 1]], b = luts[2][d[i + 2]];
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const sat = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    const boost = 1 + 0.25 * k * (1 - sat); // vibrance: muted colors gain more
    r = l + (r - l) * boost; g = l + (g - l) * boost; b = l + (b - l) * boost;
    out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = d[i + 3];
  }
  return out;
}

export async function enhanceImage(src: Img, o: EnhanceOptions, progress?: (stage: string, p?: number) => void): Promise<Img> {
  const k = o.strength / 100;
  let img: Img = { data: new Uint8ClampedArray(src.data), width: src.width, height: src.height };
  if (o.light) { progress?.('Fixing light and color'); img = { ...img, data: fixLight(img, k) }; }
  if (o.denoise) {
    progress?.('Reducing noise');
    img = { ...img, data: smoothPreservingEdges(img, Math.max(1, Math.round(Math.max(img.width, img.height) / 900)), 0.35 * k) };
  }
  if (o.upscale) {
    const onProgress: Progress = (p) => progress?.('Downloading the AI upscaler (once only)', p);
    progress?.('AI upscaling');
    img = await aiUpscale(img, 1280, onProgress);
  }
  if (o.sharpen) {
    progress?.('Sharpening details');
    const radius = Math.max(0.6, Math.max(img.width, img.height) / 2400);
    img = { ...img, data: runFilter('unsharp', img.data, img.width, img.height, { amount: 70 * k, radius, threshold: 3 }) };
  }
  return img;
}

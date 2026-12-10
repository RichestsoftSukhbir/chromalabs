// The grading "brain": reads what kind of photo this is from measurable features,
// proposes grades that suit it (each with the reason and what it teaches), and
// learns your own style from photos you have already edited (nearest neighbours).
// No model and no network: every decision is a rule you can read below.

import type { Pixels } from './analysis';
import { applyPartial, blendRecipes, cloneRecipe, defaultRecipe, recipesEqual, type DeepPartialRecipe, type Recipe } from './recipe/recipe';
import { boxBlur, luminance, rgbToLab, selectSkin, selectSky, shrink } from './vision';

/** Fixed-order feature vector. Keep the order stable: it is stored with projects. */
export const FEATURE_NAMES = ['brightness', 'shadowPoint', 'midtone', 'highlightPoint', 'range', 'saturation', 'warmth', 'tint', 'sky', 'skin', 'foliage', 'detail', 'topVsBottom', 'clipped'] as const;
export type Features = number[];

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

export function sceneFeatures(p: Pixels): Features {
  const img = shrink({ data: p.data instanceof Uint8ClampedArray ? p.data : new Uint8ClampedArray(p.data), width: p.width, height: p.height }, 192);
  const { width: w, height: h, data } = img;
  const n = w * h;
  const lum = luminance(img);
  const hist = new Uint32Array(256);
  let sat = 0, A = 0, B = 0, foliage = 0, clipped = 0, top = 0, bottom = 0;
  for (let i = 0; i < n; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    hist[Math.round(lum[i] * 255)]++;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    sat += mx ? (mx - mn) / mx : 0;
    const [, a, bb] = rgbToLab(r, g, b);
    A += a; B += bb;
    if (g > r * 1.05 && g > b * 1.05 && mx > 40) foliage++;
    if (mx >= 250) clipped++;
    if (i < n / 3) top += lum[i]; else if (i >= (2 * n) / 3) bottom += lum[i];
  }
  const pct = (f: number) => { let seen = 0; for (let i = 0; i < 256; i++) { seen += hist[i]; if (seen >= n * f) return i / 255; } return 1; };
  const blurred = boxBlur(lum, w, h, 1);
  let detail = 0;
  for (let i = 0; i < n; i++) detail += Math.abs(lum[i] - blurred[i]);
  const sky = selectSky(img).data.reduce((a, v) => a + v, 0) / n;
  const skin = selectSkin(img).data.reduce((a, v) => a + (v > 0.5 ? 1 : 0), 0) / n;
  const mean = lum.reduce((a, v) => a + v, 0) / n;
  return [mean, pct(0.05), pct(0.5), pct(0.95), pct(0.95) - pct(0.05), sat / n, B / n, A / n, sky, skin, foliage / n, (detail / n) * 20, (top - bottom) / (n / 3), clipped / n];
}

export type SceneTag = { id: string; label: string; confidence: number; evidence: string };

export function readScene(f: Features): SceneTag[] {
  const [mean, p05, p50, p95, range, sat, warm, , sky, skin, foliage, detail, topBottom, clipped] = f;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const tags: SceneTag[] = [];
  const add = (id: string, label: string, confidence: number, evidence: string) => { if (confidence > 0.3) tags.push({ id, label, confidence: clamp(confidence), evidence }); };
  add('landscape', 'Landscape', sky * 2.2 + foliage * 1.5, `Sky fills ${pct(sky)} of the frame and greenery ${pct(foliage)}.`);
  add('portrait', 'Skin tones', skin * 6 - sky * 2.5 - foliage * 1.5 - (warm > 14 ? 0.4 : 0), `Skin-like tones cover about ${pct(skin)} of the frame.`);
  add('night', 'Night or low light', (0.22 - mean) * 6, `Average brightness is only ${pct(mean)}.`);
  add('fog', 'Haze or fog', (0.5 - range) * 2.6 + (0.16 - sat) * 3 + (mean > 0.35 ? 0.2 : -0.4), `Tones span just ${pct(range)} of the range and color is muted.`);
  add('golden', 'Warm, low sun', (warm - 6) / 12 + (p50 > 0.25 && p50 < 0.7 ? 0.2 : -0.3), `The light leans warm (b* ${warm.toFixed(1)}).`);
  add('backlit', 'Backlit', (topBottom - 0.18) * 3 + (p05 < 0.05 ? 0.3 : -0.4), `The top of the frame is ${pct(Math.max(0, topBottom))} brighter than the bottom and the shadows are deep.`);
  add('flat', 'Flat light', (0.6 - range) * 2 + (0.2 - sat) * 2, `A soft tonal range (${pct(range)}) with gentle color.`);
  add('highkey', 'Bright and airy', (p50 - 0.58) * 4, `Half the photo is brighter than ${pct(p50)}.`);
  add('detail', 'Fine detail', (detail - 0.5) * 1.5, 'Lots of small edges and texture.');
  add('clipping', 'Clipped highlights', clipped * 25, `${pct(clipped)} of pixels are at pure white.`);
  add('vivid', 'Strong color', (sat - 0.38) * 5, `Average saturation is ${pct(sat)}.`);
  void p95;
  return tags.sort((a, b) => b.confidence - a.confidence);
}

export type GradeSuggestion = {
  id: string; title: string; reason: string; teaches: string;
  partial: DeepPartialRecipe; score: number;
};

/** Builds suggested grades for the photo; `current` supplies the base values they add to. */
export function suggestGrades(f: Features, current: Recipe): GradeSuggestion[] {
  const [mean, p05, p50, p95, range, sat, warm, tint, sky, skin] = f;
  const tags = new Map(readScene(f).map((t) => [t.id, t.confidence]));
  const has = (id: string) => tags.get(id) ?? 0;
  const out: GradeSuggestion[] = [];
  const hsl = (band: number, v: { h?: number; s?: number; l?: number }) => {
    const bands = current.hsl.map((b) => ({ ...b }));
    bands[band] = { h: bands[band].h + (v.h ?? 0), s: bands[band].s + (v.s ?? 0), l: bands[band].l + (v.l ?? 0) };
    return bands;
  };
  const add = (s: GradeSuggestion) => out.push(s);
  const plus = (k: keyof Recipe & string, v: number) => (current as unknown as Record<string, number>)[k] + v;

  // 1. always: a balanced starting point
  const linMid = p50 <= 0.04045 ? p50 / 12.92 : ((p50 + 0.055) / 1.055) ** 2.4;
  const ev = clamp(Math.log2(0.18 / Math.max(0.01, linMid)) * 0.5, -1.2, 1.2);
  const castT = clamp(-warm * 1.4, -25, 25), castG = clamp(tint * 1.2, -20, 20);
  add({
    id: 'balanced', title: 'Balanced correction', score: 0.55,
    reason: `Midtones sit at ${Math.round(p50 * 100)}% and the color leans ${warm > 3 ? 'warm' : warm < -3 ? 'cool' : 'neutral'}, so this centers exposure${Math.abs(warm) > 3 ? ', neutralizes the cast' : ''} and protects both ends.`,
    teaches: 'Exposure moves every tone; Highlights and Shadows recover the ends without moving the middle.',
    partial: {
      exposure: plus('exposure', ev), contrast: plus('contrast', range < 0.55 ? 12 : range > 0.9 ? -6 : 4),
      highlights: plus('highlights', p95 > 0.94 ? -30 : -10), shadows: plus('shadows', p05 < 0.05 ? 20 : 8),
      whites: plus('whites', p95 < 0.85 ? 12 : 0), blacks: plus('blacks', p05 > 0.1 ? -12 : 0),
      temp: plus('temp', Math.abs(warm) > 3 && !has('golden') ? castT : 0), tint: plus('tint', Math.abs(tint) > 3 ? castG : 0),
      vibrance: plus('vibrance', sat < 0.25 ? 12 : 4),
    },
  });

  if (has('landscape')) add({
    id: 'landscape', title: 'Landscape depth', score: 0.6 + has('landscape') * 0.4,
    reason: `${Math.round(sky * 100)}% sky: holding back the bright sky and opening the land gives both detail.`,
    teaches: 'Dehaze adds contrast where there is atmosphere; the Blue band in the Color mixer darkens just the sky.',
    partial: { highlights: plus('highlights', -40), shadows: plus('shadows', 18), dehaze: plus('dehaze', 12), texture: plus('texture', 12), vibrance: plus('vibrance', 18), hsl: hsl(5, { s: 8, l: -14 }) },
  });
  if (has('portrait')) add({
    id: 'portrait', title: 'Soft, flattering skin', score: 0.6 + has('portrait') * 0.4,
    reason: `About ${Math.round(skin * 100)}% of the frame is skin, so this softens texture and warms skin slightly while keeping eyes and hair crisp.`,
    teaches: 'Negative Texture smooths skin without blurring edges; the Orange band controls most skin tones.',
    partial: { texture: plus('texture', -18), clarity: plus('clarity', -8), highlights: plus('highlights', -12), shadows: plus('shadows', 10), temp: plus('temp', 4), hsl: hsl(1, { s: -8, l: 8 }) },
  });
  if (has('night')) add({
    id: 'night', title: 'Clean night', score: 0.6 + has('night') * 0.4,
    reason: `The photo averages ${Math.round(mean * 100)}% brightness; lifting shadows and cooling them keeps it night without losing detail.`,
    teaches: 'Night photos need noise reduction when shadows come up; a cool shadow tint reads as moonlight.',
    partial: { exposure: plus('exposure', 0.35), shadows: plus('shadows', 25), blacks: plus('blacks', -8), highlights: plus('highlights', -25), temp: plus('temp', -6), nrLuma: Math.max(current.nrLuma, 25), grading: { shadows: { hue: 222, sat: 14 }, highlights: { hue: 38, sat: 8 }, blend: 55 } },
  });
  if (has('fog')) {
    add({
      id: 'clear-haze', title: 'Cut through the haze', score: 0.55 + has('fog') * 0.4,
      reason: `Tones span only ${Math.round(range * 100)}% of the range; Dehaze and a lower black point bring the scene forward.`,
      teaches: 'Dehaze is contrast weighted toward hazy areas; Blacks sets where the darkest tone sits.',
      partial: { dehaze: plus('dehaze', 28), contrast: plus('contrast', 12), blacks: plus('blacks', -18), vibrance: plus('vibrance', 10) },
    });
    add({
      id: 'keep-mood', title: 'Keep the quiet mood', score: 0.45 + has('fog') * 0.3,
      reason: 'Fog is the subject here. Keeping it soft and cool leans into the calm instead of fighting it.',
      teaches: 'Lowering Saturation while adding a little Grain gives a film-like calm.',
      partial: { dehaze: plus('dehaze', -6), temp: plus('temp', -8), saturation: plus('saturation', -14), grain: Math.max(current.grain, 14), grading: { shadows: { hue: 210, sat: 10 }, blend: 60 } },
    });
  }
  if (has('golden')) add({
    id: 'golden', title: 'Golden glow', score: 0.55 + has('golden') * 0.4,
    reason: 'The light is already warm, so this enhances it rather than correcting it away.',
    teaches: 'Color grading puts warmth only in highlights, keeping shadows clean.',
    partial: { temp: plus('temp', 6), vibrance: plus('vibrance', 10), highlights: plus('highlights', -15), grading: { highlights: { hue: 40, sat: 18 }, shadows: { hue: 220, sat: 8 }, blend: 55, balance: 10 } },
  });
  if (has('backlit')) add({
    id: 'backlit', title: 'Rescue the backlight', score: 0.55 + has('backlit') * 0.4,
    reason: 'The bright top is much lighter than the subject, so this pulls highlights down and opens the shadows hard.',
    teaches: 'Big Highlights and Shadows moves are how you even out a backlit scene.',
    partial: { highlights: plus('highlights', -60), shadows: plus('shadows', 50), whites: plus('whites', -10), clarity: plus('clarity', 6) },
  });
  if (has('flat') && !has('fog')) add({
    id: 'punch', title: 'Add punch', score: 0.5 + has('flat') * 0.4,
    reason: 'The light is soft and even; contrast and vibrance give it shape and color.',
    teaches: 'Vibrance boosts muted colors more than strong ones, so it avoids garish skin.',
    partial: { contrast: plus('contrast', 22), vibrance: plus('vibrance', 24), clarity: plus('clarity', 10), pcLights: plus('pcLights', 8), pcDarks: plus('pcDarks', -8) },
  });
  if (has('highkey')) add({
    id: 'airy', title: 'Bright and airy', score: 0.5 + has('highkey') * 0.3,
    reason: 'Most tones are already light. Softening contrast and color keeps it clean and open.',
    teaches: 'Lifting Shadows and lowering Contrast flattens the tonal range on purpose.',
    partial: { exposure: plus('exposure', 0.15), highlights: plus('highlights', -20), shadows: plus('shadows', 25), contrast: plus('contrast', -12), saturation: plus('saturation', -8), temp: plus('temp', 3) },
  });
  if (has('vivid')) add({
    id: 'restrain', title: 'Calm strong color', score: 0.45 + has('vivid') * 0.3,
    reason: 'Saturation is already high; easing it slightly keeps detail in the most colorful areas.',
    teaches: 'Over-saturated colors lose texture first; small negative Saturation brings it back.',
    partial: { saturation: plus('saturation', -12), vibrance: plus('vibrance', 6), highlights: plus('highlights', -10) },
  });
  // creative looks that work on most photos
  add({
    id: 'cinematic', title: 'Cinematic teal and orange', score: 0.35,
    reason: 'A creative look: cool shadows against warm highlights separates subject from background.',
    teaches: 'Split toning in Color grading: opposite hues in shadows and highlights.',
    partial: { contrast: plus('contrast', 10), highlights: plus('highlights', -20), shadows: plus('shadows', 8), saturation: plus('saturation', -8), vignette: Math.min(current.vignette, -12), grading: { shadows: { hue: 200, sat: 20 }, highlights: { hue: 36, sat: 18 }, blend: 62 } },
  });
  if (range > 0.55) add({
    id: 'mono', title: 'Black and white', score: 0.3 + (sat < 0.2 ? 0.2 : 0),
    reason: 'There is enough tonal range here for a strong monochrome.',
    teaches: 'In black and white, the B&W mixer decides how bright each original color becomes.',
    partial: { profile: 'monochrome', profileAmount: 100, contrast: plus('contrast', 14), clarity: plus('clarity', 8), grain: Math.max(current.grain, 10) },
  });

  return out.sort((a, b) => b.score - a.score);
}

export function suggestionRecipe(current: Recipe, s: GradeSuggestion, strength = 100): Recipe {
  const target = applyPartial(current, s.partial);
  return strength === 100 ? target : blendRecipes(current, target, strength / 100);
}

// ---------------------------------------------------------------------------
// style memory

export type Memory = { id: string; name: string; features: Features; recipe: Recipe; thumbnail?: string };

/** Spread of each feature, used to weight distances so no single one dominates. */
const SCALE = [0.2, 0.08, 0.2, 0.15, 0.25, 0.15, 8, 5, 0.25, 0.08, 0.25, 0.6, 0.3, 0.05];

export function featureDistance(a: Features, b: Features) {
  let d = 0;
  for (let i = 0; i < SCALE.length; i++) d += ((a[i] - b[i]) / SCALE[i]) ** 2;
  return Math.sqrt(d / SCALE.length);
}

/** Global grading choices only: geometry, crop, masks and retouching never transfer. */
function styleOf(r: Recipe): Recipe {
  const base = defaultRecipe();
  const out = cloneRecipe(r);
  out.crop = base.crop; out.masks = []; out.spots = [];
  for (const k of ['rotate', 'distortion', 'vignetteLens', 'vertical', 'horizontal', 'scale', 'aspect', 'offsetX', 'offsetY', 'caRed', 'caBlue'] as const) {
    if (k in out) (out as unknown as Record<string, number>)[k] = (base as unknown as Record<string, number>)[k];
  }
  return out;
}

export type StyleMatch = { recipe: Recipe; neighbours: { memory: Memory; similarity: number }[] };

/** Weighted blend of the edits you made to the most similar photos. */
export function matchStyle(f: Features, memories: Memory[], current: Recipe, k = 3): StyleMatch | null {
  const edited = memories.filter((m) => m.features.length === FEATURE_NAMES.length && !recipesEqual(styleOf(m.recipe), defaultRecipe()));
  if (!edited.length) return null;
  const ranked = edited.map((m) => ({ memory: m, d: featureDistance(f, m.features) })).sort((a, b) => a.d - b.d).slice(0, k);
  const weights = ranked.map((r) => 1 / (0.15 + r.d));
  const total = weights.reduce((a, v) => a + v, 0);
  // blend progressively: running weighted average of recipes
  let acc = styleOf(ranked[0].memory.recipe), sum = weights[0];
  for (let i = 1; i < ranked.length; i++) {
    sum += weights[i];
    acc = blendRecipes(acc, styleOf(ranked[i].memory.recipe), weights[i] / sum);
  }
  const keep = { crop: current.crop, masks: current.masks, spots: current.spots };
  return {
    recipe: { ...acc, ...keep },
    neighbours: ranked.map((r, i) => ({ memory: r.memory, similarity: clamp(1 - r.d / 3) * (weights[i] / total) * ranked.length })),
  };
}

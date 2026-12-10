// The edit recipe is the single source of truth for every adjustment.
// Originals are never modified; a recipe is replayed on the GPU.
// Version 2 adds detail, optics, geometry, crop, calibration, effects, local masks and spots.

import { blendCurves, identityCurve, type CurveSet } from '@/lib/engine/curves';

export const ENGINE_VERSION = '2.0.0';

export type HslBand = { h: number; s: number; l: number };
export type GradeZone = { hue: number; sat: number; lum: number };
export type Grading = { shadows: GradeZone; midtones: GradeZone; highlights: GradeZone; global: GradeZone; balance: number; blend: number };

export type ProfileId = 'color' | 'vivid' | 'neutral' | 'portrait' | 'landscape' | 'flat' | 'monochrome';
export const PROFILES: { id: ProfileId; label: string; note: string }[] = [
  { id: 'color', label: 'Color', note: 'Balanced starting point' },
  { id: 'vivid', label: 'Vivid', note: 'More saturation and punch' },
  { id: 'neutral', label: 'Neutral', note: 'Lower contrast, restrained color' },
  { id: 'portrait', label: 'Portrait', note: 'Gentle contrast, warmer skin' },
  { id: 'landscape', label: 'Landscape', note: 'Richer greens and blues' },
  { id: 'flat', label: 'Flat', note: 'Low contrast base for grading' },
  { id: 'monochrome', label: 'Monochrome', note: 'Black and white with a color mixer' },
];

/** Local adjustment values. Exposure is in stops, everything else −100..100. */
export type MaskAdjust = {
  exposure: number; contrast: number; highlights: number; shadows: number; whites: number; blacks: number;
  temp: number; tint: number; saturation: number; clarity: number; dehaze: number; texture: number;
};
export const MASK_ADJUST_KEYS = ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'saturation', 'clarity', 'dehaze', 'texture'] as const;

/** Brush stroke in source-image coordinates (0..1). size and feather are fractions of the long edge. */
export type Stroke = { pts: number[]; size: number; feather: number; flow: number; erase: boolean };
export type MaskKind = 'brush' | 'linear' | 'radial' | 'luminance' | 'color' | 'all' | 'subject' | 'sky' | 'background' | 'near' | 'far';
/** Coverage computed from the photo (subject, sky), one byte per cell, base64. */
export type MaskRaster = { id: string; w: number; h: number; data: string };
export type MaskRange = { kind: 'none' | 'luminance' | 'color'; lo: number; hi: number; smooth: number; hue: number; hueRange: number; satMin: number };
export type Mask = {
  id: string;
  name: string;
  kind: MaskKind;
  visible: boolean;
  invert: boolean;
  opacity: number;
  /** linear: start → end (full effect at start) */
  linear: { x0: number; y0: number; x1: number; y1: number };
  /** radial: centre, radii (fraction of width/height), rotation in degrees, feather 0..100 */
  radial: { cx: number; cy: number; rx: number; ry: number; angle: number; feather: number };
  range: MaskRange;
  strokes: Stroke[];
  adjust: MaskAdjust;
  raster?: MaskRaster;
};

export type SpotKind = 'heal' | 'clone' | 'redeye';
/** Retouch spot. x,y destination and sx,sy source in source-image coordinates; r is a fraction of the long edge. */
export type Spot = { id: string; kind: SpotKind; x: number; y: number; sx: number; sy: number; r: number; feather: number; opacity: number };

export type Crop = { x: number; y: number; w: number; h: number; quarter: 0 | 1 | 2 | 3; flipH: boolean; flipV: boolean; aspect: string };

export type SliderKey =
  // basic
  | 'profileAmount' | 'temp' | 'tint' | 'exposure' | 'contrast' | 'highlights' | 'shadows' | 'whites' | 'blacks'
  | 'texture' | 'clarity' | 'dehaze' | 'vibrance' | 'saturation'
  // parametric curve
  | 'pcHighlights' | 'pcLights' | 'pcDarks' | 'pcShadows' | 'pcSplit1' | 'pcSplit2' | 'pcSplit3'
  // detail
  | 'sharpenAmount' | 'sharpenRadius' | 'sharpenDetail' | 'sharpenMasking'
  | 'nrLuma' | 'nrLumaDetail' | 'nrColor' | 'nrColorDetail'
  // optics
  | 'lensDistortion' | 'lensVignette' | 'lensVignetteMid' | 'caRed' | 'caBlue' | 'defringePurple' | 'defringeGreen'
  // geometry
  | 'straighten' | 'geoVertical' | 'geoHorizontal' | 'geoRotate' | 'geoAspect' | 'geoScale' | 'geoOffsetX' | 'geoOffsetY'
  // effects
  | 'vignette' | 'vignetteMid' | 'vignetteRound' | 'vignetteFeather' | 'vignetteHighlights'
  | 'grain' | 'grainSize' | 'grainRough'
  | 'glow' | 'glowThreshold' | 'glowRadius' | 'glowWarmth'
  | 'lensBlur' | 'lensBlurX' | 'lensBlurY' | 'lensBlurRange' | 'lensBlurLinear' | 'lensBlurAngle'
  | 'motionBlur' | 'motionAngle'
  // calibration
  | 'calShadowTint' | 'calRedHue' | 'calRedSat' | 'calGreenHue' | 'calGreenSat' | 'calBlueHue' | 'calBlueSat';

export type Recipe = Record<SliderKey, number> & {
  profile: ProfileId;
  curves: CurveSet;
  hsl: HslBand[];
  bw: number[];
  grading: Grading;
  crop: Crop;
  masks: Mask[];
  spots: Spot[];
};

export type DeepPartialRecipe = Partial<Record<SliderKey, number>> & {
  profile?: ProfileId;
  curves?: Partial<CurveSet>;
  hsl?: Partial<HslBand>[];
  bw?: number[];
  grading?: Partial<Omit<Grading, 'shadows' | 'midtones' | 'highlights' | 'global'>> & {
    shadows?: Partial<GradeZone>; midtones?: Partial<GradeZone>; highlights?: Partial<GradeZone>; global?: Partial<GradeZone>;
  };
  crop?: Partial<Crop>;
  masks?: unknown[];
  spots?: unknown[];
};

export type ControlDef = { label: string; min: number; max: number; step: number; def: number; digits?: number; unit?: string; signed?: boolean };

export const HSL_BANDS = [
  { id: 'red', label: 'Red', swatch: '#d9534f' },
  { id: 'orange', label: 'Orange', swatch: '#e08a3c' },
  { id: 'yellow', label: 'Yellow', swatch: '#d8c447' },
  { id: 'green', label: 'Green', swatch: '#5aa85a' },
  { id: 'aqua', label: 'Aqua', swatch: '#4bb0b0' },
  { id: 'blue', label: 'Blue', swatch: '#4a7fd0' },
  { id: 'purple', label: 'Purple', swatch: '#8a63c9' },
  { id: 'magenta', label: 'Magenta', swatch: '#c45aa6' },
] as const;

const s = (label: string, min = -100, max = 100, def = 0, extra: Partial<ControlDef> = {}): ControlDef => ({ label, min, max, step: 1, def, ...extra });
const u = (label: string, def = 0, max = 100, extra: Partial<ControlDef> = {}): ControlDef => ({ label, min: 0, max, step: 1, def, signed: false, ...extra });

/** Ranges mirror common raw-editor conventions so XMP values map 1:1. */
export const CONTROLS: Record<SliderKey, ControlDef> = {
  profileAmount: u('Amount', 100, 200),
  temp: s('Temp'), tint: s('Tint'),
  exposure: { label: 'Exposure', min: -5, max: 5, step: 0.01, def: 0, digits: 2, unit: 'EV' },
  contrast: s('Contrast'), highlights: s('Highlights'), shadows: s('Shadows'), whites: s('Whites'), blacks: s('Blacks'),
  texture: s('Texture'), clarity: s('Clarity'), dehaze: s('Dehaze'), vibrance: s('Vibrance'), saturation: s('Saturation'),

  pcHighlights: s('Highlights'), pcLights: s('Lights'), pcDarks: s('Darks'), pcShadows: s('Shadows'),
  pcSplit1: u('Shadow split', 25, 100, { min: 5 }), pcSplit2: u('Midtone split', 50, 100, { min: 10 }), pcSplit3: u('Highlight split', 75, 100, { min: 15 }),

  sharpenAmount: u('Amount', 0, 150), sharpenRadius: { label: 'Radius', min: 0.5, max: 3, step: 0.1, def: 1, digits: 1, signed: false },
  sharpenDetail: u('Detail', 25), sharpenMasking: u('Masking', 0),
  nrLuma: u('Luminance', 0), nrLumaDetail: u('Detail', 50), nrColor: u('Color', 0), nrColorDetail: u('Color detail', 50),

  lensDistortion: s('Distortion'), lensVignette: s('Vignetting'), lensVignetteMid: u('Midpoint', 50),
  caRed: s('Red / cyan fringe'), caBlue: s('Blue / yellow fringe'), defringePurple: u('Purple amount', 0, 20), defringeGreen: u('Green amount', 0, 20),

  straighten: { label: 'Straighten', min: -45, max: 45, step: 0.1, def: 0, digits: 1, unit: '°' },
  geoVertical: s('Vertical'), geoHorizontal: s('Horizontal'),
  geoRotate: { label: 'Rotate', min: -10, max: 10, step: 0.1, def: 0, digits: 1, unit: '°' },
  geoAspect: s('Aspect'), geoScale: u('Scale', 100, 150, { min: 50 }), geoOffsetX: s('X offset'), geoOffsetY: s('Y offset'),

  vignette: s('Amount'), vignetteMid: u('Midpoint', 50), vignetteRound: s('Roundness'), vignetteFeather: u('Feather', 50), vignetteHighlights: u('Highlights', 0),
  grain: u('Amount', 0), grainSize: u('Size', 25), grainRough: u('Roughness', 50),
  glow: u('Amount', 0), glowThreshold: u('Threshold', 70), glowRadius: u('Spread', 50), glowWarmth: s('Warmth'),
  lensBlur: u('Amount', 0), lensBlurX: u('Focus X', 50), lensBlurY: u('Focus Y', 50), lensBlurRange: u('Focus range', 30), lensBlurLinear: u('Linear focus', 0, 1), lensBlurAngle: s('Focus angle', -90, 90),
  motionBlur: u('Amount', 0), motionAngle: s('Direction', -90, 90),

  calShadowTint: s('Shadows tint'), calRedHue: s('Red hue'), calRedSat: s('Red saturation'),
  calGreenHue: s('Green hue'), calGreenSat: s('Green saturation'), calBlueHue: s('Blue hue'), calBlueSat: s('Blue saturation'),
};

export const SLIDER_KEYS = Object.keys(CONTROLS) as SliderKey[];

export const ZONES = ['shadows', 'midtones', 'highlights'] as const;
export const GRADE_ZONES = ['shadows', 'midtones', 'highlights', 'global'] as const;
export const CHANNELS = ['rgb', 'r', 'g', 'b'] as const;
export const MAX_MASKS = 8;
export const MAX_SPOTS = 16;

export const defaultCrop = (): Crop => ({ x: 0, y: 0, w: 1, h: 1, quarter: 0, flipH: false, flipV: false, aspect: 'original' });
export const defaultMaskAdjust = (): MaskAdjust => Object.fromEntries(MASK_ADJUST_KEYS.map((k) => [k, 0])) as MaskAdjust;
export const defaultRange = (): MaskRange => ({ kind: 'none', lo: 0, hi: 100, smooth: 20, hue: 0, hueRange: 30, satMin: 10 });

export function newMask(kind: MaskKind, id: string, n: number): Mask {
  const names: Record<MaskKind, string> = { brush: 'Brush', linear: 'Linear gradient', radial: 'Radial gradient', luminance: 'Luminance range', color: 'Color range', all: 'Whole image', subject: 'AI subject', sky: 'Sky', background: 'AI background', near: 'AI foreground', far: 'AI distance' };
  return {
    id, name: `${names[kind]} ${n}`, kind, visible: true, invert: false, opacity: 100,
    linear: { x0: 0.5, y0: 0.15, x1: 0.5, y1: 0.55 },
    radial: { cx: 0.5, cy: 0.5, rx: 0.25, ry: 0.3, angle: 0, feather: 50 },
    range: kind === 'luminance' ? { ...defaultRange(), kind: 'luminance', lo: 60, hi: 100 } : kind === 'color' ? { ...defaultRange(), kind: 'color' } : defaultRange(),
    strokes: [],
    adjust: defaultMaskAdjust(),
  };
}

export function defaultRecipe(): Recipe {
  const sliders = Object.fromEntries(SLIDER_KEYS.map((k) => [k, CONTROLS[k].def])) as Record<SliderKey, number>;
  return {
    ...sliders,
    profile: 'color',
    curves: { rgb: identityCurve(), r: identityCurve(), g: identityCurve(), b: identityCurve() },
    hsl: HSL_BANDS.map(() => ({ h: 0, s: 0, l: 0 })),
    bw: HSL_BANDS.map(() => 0),
    grading: {
      shadows: { hue: 220, sat: 0, lum: 0 },
      midtones: { hue: 40, sat: 0, lum: 0 },
      highlights: { hue: 40, sat: 0, lum: 0 },
      global: { hue: 40, sat: 0, lum: 0 },
      balance: 0,
      blend: 50,
    },
    crop: defaultCrop(),
    masks: [],
    spots: [],
  };
}

export const cloneRecipe = <T>(r: T): T => structuredClone(r);

const clampN = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const clamp01 = (v: number) => clampN(v, 0, 1);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const isNum = (v: unknown): boolean => (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)));
const num = (v: unknown, def: number, lo: number, hi: number) => (isNum(v) ? clampN(Number(v), lo, hi) : def);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown, max = 60) => (typeof v === 'string' ? v.slice(0, max) : '');

function normalizeMask(raw: unknown, i: number): Mask | null {
  const m = obj(raw);
  if (!m) return null;
  const kinds: MaskKind[] = ['brush', 'linear', 'radial', 'luminance', 'color', 'all', 'subject', 'sky', 'background', 'near', 'far'];
  const kind = kinds.includes(m.kind as MaskKind) ? (m.kind as MaskKind) : 'all';
  const base = newMask(kind, str(m.id, 40) || `mask-${i}`, i + 1);
  base.name = str(m.name) || base.name;
  base.visible = m.visible !== false;
  base.invert = m.invert === true;
  base.opacity = num(m.opacity, 100, 0, 100);
  const l = obj(m.linear);
  if (l) base.linear = { x0: num(l.x0, 0.5, -1, 2), y0: num(l.y0, 0.15, -1, 2), x1: num(l.x1, 0.5, -1, 2), y1: num(l.y1, 0.55, -1, 2) };
  const r = obj(m.radial);
  if (r) base.radial = { cx: num(r.cx, 0.5, -1, 2), cy: num(r.cy, 0.5, -1, 2), rx: num(r.rx, 0.25, 0.005, 2), ry: num(r.ry, 0.3, 0.005, 2), angle: num(r.angle, 0, -180, 180), feather: num(r.feather, 50, 0, 100) };
  const rg = obj(m.range);
  if (rg) base.range = {
    kind: rg.kind === 'luminance' || rg.kind === 'color' ? rg.kind : 'none',
    lo: num(rg.lo, 0, 0, 100), hi: num(rg.hi, 100, 0, 100), smooth: num(rg.smooth, 20, 0, 100),
    hue: num(rg.hue, 0, 0, 360), hueRange: num(rg.hueRange, 30, 2, 180), satMin: num(rg.satMin, 10, 0, 100),
  };
  if (Array.isArray(m.strokes)) base.strokes = m.strokes.slice(0, 400).map((st) => {
    const o = obj(st);
    if (!o || !Array.isArray(o.pts)) return null;
    const pts = o.pts.slice(0, 4000).map(Number).filter(Number.isFinite).map((v) => clampN(v, -0.5, 1.5));
    if (pts.length < 2) return null;
    return { pts: pts.length % 2 ? pts.slice(0, -1) : pts, size: num(o.size, 0.05, 0.001, 1), feather: num(o.feather, 50, 0, 100), flow: num(o.flow, 100, 1, 100), erase: o.erase === true };
  }).filter((x): x is Stroke => !!x);
  const ras = obj(m.raster);
  if (ras && typeof ras.data === 'string' && /^[A-Za-z0-9+/=]*$/.test(ras.data)) {
    const w = Math.round(num(ras.w, 0, 0, 512)), h = Math.round(num(ras.h, 0, 0, 512));
    if (w > 0 && h > 0 && ras.data.length === Math.ceil(w * h / 3) * 4) base.raster = { id: str(ras.id, 40) || `r${i}`, w, h, data: ras.data };
  }
  const a = obj(m.adjust);
  if (a) for (const k of MASK_ADJUST_KEYS) base.adjust[k] = k === 'exposure' ? num(a[k], 0, -4, 4) : num(a[k], 0, -100, 100);
  return base;
}

function normalizeSpot(raw: unknown, i: number): Spot | null {
  const p = obj(raw);
  if (!p) return null;
  const kind: SpotKind = p.kind === 'clone' || p.kind === 'redeye' ? p.kind : 'heal';
  return {
    id: str(p.id, 40) || `spot-${i}`, kind,
    x: num(p.x, 0.5, 0, 1), y: num(p.y, 0.5, 0, 1), sx: num(p.sx, 0.55, 0, 1), sy: num(p.sy, 0.5, 0, 1),
    r: num(p.r, 0.02, 0.002, 0.25), feather: num(p.feather, 50, 0, 100), opacity: num(p.opacity, 100, 0, 100),
  };
}

/** Fill missing fields from defaults and clamp everything, so partial, old (v1) or untrusted recipes always load. */
export function normalize(partial: unknown, base: Recipe = defaultRecipe()): Recipe {
  const out = cloneRecipe(base);
  const p = obj(partial);
  if (!p) return out;
  for (const k of SLIDER_KEYS) if (isNum(p[k])) out[k] = clampN(Number(p[k]), CONTROLS[k].min, CONTROLS[k].max);
  if (PROFILES.some((x) => x.id === p.profile)) out.profile = p.profile as ProfileId;

  const curves = obj(p.curves);
  if (curves) for (const ch of CHANNELS) {
    const pts = curves[ch];
    if (Array.isArray(pts) && pts.length >= 2 && pts.length <= 32) {
      const clean = pts
        .filter((q): q is [unknown, unknown] => Array.isArray(q) && q.length === 2 && isNum(q[0]) && isNum(q[1]))
        .map(([x, y]) => [clamp01(Number(x)), clamp01(Number(y))] as [number, number])
        .sort((a, b) => a[0] - b[0]);
      if (clean.length >= 2) out.curves[ch] = clean;
    }
  }
  if (Array.isArray(p.hsl)) p.hsl.slice(0, 8).forEach((b, i) => {
    const band = obj(b);
    if (band) for (const f of ['h', 's', 'l'] as const) if (isNum(band[f])) out.hsl[i][f] = clampN(Number(band[f]), -100, 100);
  });
  if (Array.isArray(p.bw)) p.bw.slice(0, 8).forEach((v, i) => { if (isNum(v)) out.bw[i] = clampN(Number(v), -100, 100); });

  const g = obj(p.grading);
  if (g) {
    for (const z of GRADE_ZONES) {
      const src = obj(g[z]);
      if (!src) continue;
      if (isNum(src.hue)) out.grading[z].hue = ((Number(src.hue) % 360) + 360) % 360;
      if (isNum(src.sat)) out.grading[z].sat = clampN(Number(src.sat), 0, 100);
      if (isNum(src.lum)) out.grading[z].lum = clampN(Number(src.lum), -100, 100);
    }
    if (isNum(g.balance)) out.grading.balance = clampN(Number(g.balance), -100, 100);
    if (isNum(g.blend)) out.grading.blend = clampN(Number(g.blend), 0, 100);
  }

  const c = obj(p.crop);
  if (c) {
    const x = num(c.x, out.crop.x, 0, 0.99), y = num(c.y, out.crop.y, 0, 0.99);
    out.crop = {
      x, y,
      w: num(c.w, out.crop.w, 0.01, 1 - x), h: num(c.h, out.crop.h, 0.01, 1 - y),
      quarter: ([0, 1, 2, 3].includes(Number(c.quarter)) ? Number(c.quarter) : out.crop.quarter) as Crop['quarter'],
      flipH: typeof c.flipH === 'boolean' ? c.flipH : out.crop.flipH,
      flipV: typeof c.flipV === 'boolean' ? c.flipV : out.crop.flipV,
      aspect: str(c.aspect, 12) || out.crop.aspect,
    };
  }
  if (Array.isArray(p.masks)) out.masks = p.masks.slice(0, MAX_MASKS).map(normalizeMask).filter((m): m is Mask => !!m);
  if (Array.isArray(p.spots)) out.spots = p.spots.slice(0, MAX_SPOTS).map(normalizeSpot).filter((m): m is Spot => !!m);
  return out;
}

/** Apply a (partial) preset on top of a recipe; fields the preset omits keep their current value. */
export function applyPartial(base: Recipe, partial: DeepPartialRecipe): Recipe {
  return normalize(partial, base);
}

export function roundRecipe(r: Recipe): Recipe {
  for (const k of SLIDER_KEYS) {
    const step = CONTROLS[k].step;
    const d = CONTROLS[k].digits ?? (step < 1 ? 2 : 0);
    r[k] = +r[k].toFixed(d);
  }
  r.hsl.forEach((b) => { b.h = Math.round(b.h); b.s = Math.round(b.s); b.l = Math.round(b.l); });
  r.bw = r.bw.map(Math.round);
  for (const z of GRADE_ZONES) {
    const g = r.grading[z];
    g.hue = Math.round(g.hue); g.sat = Math.round(g.sat); g.lum = Math.round(g.lum);
  }
  r.grading.balance = Math.round(r.grading.balance);
  r.grading.blend = Math.round(r.grading.blend);
  return r;
}

/** Preset intensity: move from `base` toward `target` by t, parameter by parameter. */
export function blendRecipes(base: Recipe, target: Recipe, t: number): Recipe {
  const out = cloneRecipe(base);
  for (const k of SLIDER_KEYS) out[k] = lerp(base[k], target[k], t);
  for (const ch of CHANNELS) out.curves[ch] = blendCurves(base.curves[ch], target.curves[ch], t);
  out.hsl = base.hsl.map((b, i) => ({ h: lerp(b.h, target.hsl[i].h, t), s: lerp(b.s, target.hsl[i].s, t), l: lerp(b.l, target.hsl[i].l, t) }));
  out.bw = base.bw.map((v, i) => lerp(v, target.bw[i], t));
  for (const z of GRADE_ZONES) {
    const a = base.grading[z], b = target.grading[z];
    out.grading[z] = { hue: b.sat > 0 && (a.sat === 0 || t >= 0.5) ? b.hue : a.hue, sat: lerp(a.sat, b.sat, t), lum: lerp(a.lum, b.lum, t) };
  }
  out.grading.balance = lerp(base.grading.balance, target.grading.balance, t);
  out.grading.blend = lerp(base.grading.blend, target.grading.blend, t);
  if (t > 0) out.profile = target.profile;
  if (t >= 0.5) { out.masks = cloneRecipe(target.masks); out.spots = cloneRecipe(target.spots); out.crop = cloneRecipe(target.crop); }
  return roundRecipe(out);
}

export const recipesEqual = (a: Recipe, b: Recipe) => JSON.stringify(a) === JSON.stringify(b);

/** Which top-level areas differ from the defaults. */
export function changedKeys(r: Recipe): string[] {
  const d = defaultRecipe(), out: string[] = [];
  for (const k of SLIDER_KEYS) if (r[k] !== d[k]) out.push(k);
  if (r.profile !== d.profile) out.push('profile');
  for (const ch of CHANNELS) if (JSON.stringify(r.curves[ch]) !== JSON.stringify(d.curves[ch])) out.push(`curves.${ch}`);
  r.hsl.forEach((b, i) => { if (b.h || b.s || b.l) out.push(`hsl.${HSL_BANDS[i].id}`); });
  r.bw.forEach((v, i) => { if (v) out.push(`bw.${HSL_BANDS[i].id}`); });
  for (const z of GRADE_ZONES) if (r.grading[z].sat || r.grading[z].lum) out.push(`grading.${z}`);
  if (r.grading.balance !== d.grading.balance) out.push('grading.balance');
  if (JSON.stringify(r.crop) !== JSON.stringify(d.crop)) out.push('crop');
  if (r.masks.length) out.push('masks');
  if (r.spots.length) out.push('spots');
  return out;
}

// ---------- settings groups, for copy / paste / sync ----------
export const SETTING_GROUPS = [
  { id: 'basic', label: 'Light and presence', keys: ['profile', 'profileAmount', 'temp', 'tint', 'exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'texture', 'clarity', 'dehaze', 'vibrance', 'saturation'] },
  { id: 'curves', label: 'Tone curve', keys: ['curves', 'pcHighlights', 'pcLights', 'pcDarks', 'pcShadows', 'pcSplit1', 'pcSplit2', 'pcSplit3'] },
  { id: 'color', label: 'Color mixer and B&W', keys: ['hsl', 'bw'] },
  { id: 'grading', label: 'Color grading', keys: ['grading'] },
  { id: 'detail', label: 'Detail', keys: ['sharpenAmount', 'sharpenRadius', 'sharpenDetail', 'sharpenMasking', 'nrLuma', 'nrLumaDetail', 'nrColor', 'nrColorDetail'] },
  { id: 'optics', label: 'Lens corrections', keys: ['lensDistortion', 'lensVignette', 'lensVignetteMid', 'caRed', 'caBlue', 'defringePurple', 'defringeGreen'] },
  { id: 'geometry', label: 'Geometry and crop', keys: ['straighten', 'geoVertical', 'geoHorizontal', 'geoRotate', 'geoAspect', 'geoScale', 'geoOffsetX', 'geoOffsetY', 'crop'] },
  { id: 'effects', label: 'Effects', keys: ['vignette', 'vignetteMid', 'vignetteRound', 'vignetteFeather', 'vignetteHighlights', 'grain', 'grainSize', 'grainRough', 'glow', 'glowThreshold', 'glowRadius', 'glowWarmth', 'lensBlur', 'lensBlurX', 'lensBlurY', 'lensBlurRange', 'lensBlurLinear', 'lensBlurAngle', 'motionBlur', 'motionAngle'] },
  { id: 'calibration', label: 'Calibration', keys: ['calShadowTint', 'calRedHue', 'calRedSat', 'calGreenHue', 'calGreenSat', 'calBlueHue', 'calBlueSat'] },
  { id: 'masks', label: 'Masks', keys: ['masks'] },
  { id: 'spots', label: 'Healing spots', keys: ['spots'] },
] as const;
export type SettingGroupId = (typeof SETTING_GROUPS)[number]['id'];

/** Copies the chosen groups from `from` onto `to`. */
export function pickGroups(from: Recipe, to: Recipe, groups: SettingGroupId[]): Recipe {
  const out = cloneRecipe(to) as unknown as Record<string, unknown>;
  const src = cloneRecipe(from) as unknown as Record<string, unknown>;
  for (const g of SETTING_GROUPS) if (groups.includes(g.id)) for (const k of g.keys) out[k] = src[k];
  return out as unknown as Recipe;
}

// ---------- output geometry ----------
/** Width and height of the oriented frame (after quarter turns), before crop. */
export function frameSize(srcW: number, srcH: number, crop: Crop): [number, number] {
  return crop.quarter % 2 ? [srcH, srcW] : [srcW, srcH];
}

/** Pixel size of the rendered output. */
export function outputSize(srcW: number, srcH: number, crop: Crop): [number, number] {
  const [fw, fh] = frameSize(srcW, srcH, crop);
  return [Math.max(1, Math.round(crop.w * fw)), Math.max(1, Math.round(crop.h * fh))];
}

export const ASPECTS: { id: string; label: string; ratio: number | null }[] = [
  { id: 'original', label: 'Original', ratio: null },
  { id: 'free', label: 'Free', ratio: null },
  { id: '1:1', label: '1 : 1', ratio: 1 },
  { id: '4:5', label: '4 : 5', ratio: 4 / 5 },
  { id: '5:4', label: '5 : 4', ratio: 5 / 4 },
  { id: '3:2', label: '3 : 2', ratio: 3 / 2 },
  { id: '2:3', label: '2 : 3', ratio: 2 / 3 },
  { id: '16:9', label: '16 : 9', ratio: 16 / 9 },
  { id: '9:16', label: '9 : 16', ratio: 9 / 16 },
  { id: '4:3', label: '4 : 3', ratio: 4 / 3 },
];

/** Largest crop of the given pixel aspect that fits inside a frame rotated by `deg`, centred on the current crop. */
export function fitCropToRotation(crop: Crop, deg: number, fw: number, fh: number): Crop {
  const a = Math.abs((deg * Math.PI) / 180);
  if (a < 1e-4) return crop;
  const cw = crop.w * fw, ch = crop.h * fh;
  const cos = Math.cos(a), sin = Math.sin(a);
  // scale needed so the crop's rotated bounding box stays inside the frame
  const k = Math.min(1, fw / (cw * cos + ch * sin), fh / (cw * sin + ch * cos));
  if (k >= 1) return crop;
  const w = crop.w * k, h = crop.h * k;
  return { ...crop, w, h, x: Math.min(1 - w, Math.max(0, crop.x + (crop.w - w) / 2)), y: Math.min(1 - h, Math.max(0, crop.y + (crop.h - h) / 2)) };
}

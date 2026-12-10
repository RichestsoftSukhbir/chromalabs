import type { Pixels } from './analysis';
import { applyPartial, CONTROLS, defaultRecipe, SLIDER_KEYS, type DeepPartialRecipe, type ProfileId, type Recipe } from './recipe/recipe';

export const SMART_GRADE_INTENTS = ['natural', 'warm', 'cool', 'portrait', 'landscape', 'night', 'cinematic', 'film', 'vibrant', 'muted', 'monochrome'] as const;
export type SmartGradeIntent = typeof SMART_GRADE_INTENTS[number];

export const SMART_GRADE_LABELS: Record<SmartGradeIntent, string> = {
  natural: 'Natural correction', warm: 'Warm light', cool: 'Cool light',
  portrait: 'Soft portrait', landscape: 'Landscape detail', night: 'Low-key night', cinematic: 'Cinematic',
  film: 'Film print', vibrant: 'Vibrant', muted: 'Muted', monochrome: 'Monochrome',
};

export type SmartGradeResult = {
  recipe: Recipe;
  intent: SmartGradeIntent;
  confidence: number;
  findings: string[];
};

export const SMART_GRADE_MIX = { tone: 100, color: 100, look: 100 };
export type SmartGradeMix = typeof SMART_GRADE_MIX;

type Stats = {
  low: number; mid: number; high: number; spread: number;
  red: number; green: number; blue: number; saturation: number;
  clipped: number; crushed: number; count: number;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const signed = (value: number, digits = 0) => Number(value.toFixed(digits));

function stats(pixels: Pixels): Stats {
  const histogram = new Uint32Array(256);
  let red = 0, green = 0, blue = 0, saturation = 0, clipped = 0, crushed = 0, count = 0;
  for (let i = 0; i + 3 < pixels.data.length; i += 4) {
    if (pixels.data[i + 3] < 240) continue;
    const r = pixels.data[i] / 255, g = pixels.data[i + 1] / 255, b = pixels.data[i + 2] / 255;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    histogram[Math.round(y * 255)]++;
    red += r; green += g; blue += b;
    saturation += Math.max(r, g, b) - Math.min(r, g, b);
    if (Math.max(r, g, b) >= 0.985) clipped++;
    if (Math.max(r, g, b) <= 0.025) crushed++;
    count++;
  }
  const percentile = (fraction: number) => {
    let seen = 0;
    for (let i = 0; i < histogram.length; i++) {
      seen += histogram[i];
      if (seen >= count * fraction) return i / 255;
    }
    return 1;
  };
  const low = percentile(0.01), mid = percentile(0.5), high = percentile(0.99);
  return {
    low, mid, high, spread: high - low,
    red: red / Math.max(1, count), green: green / Math.max(1, count), blue: blue / Math.max(1, count),
    saturation: saturation / Math.max(1, count), clipped: clipped / Math.max(1, count),
    crushed: crushed / Math.max(1, count), count,
  };
}

function add(base: number, delta: number, min: number, max: number, digits = 0) {
  return signed(clamp(base + delta, min, max), digits);
}

function intentAdjustments(intent: SmartGradeIntent, k: number, corrected: Recipe): DeepPartialRecipe {
  const scale = (value: number) => value * k;
  const adjustments: Record<SmartGradeIntent, DeepPartialRecipe> = {
    natural: { profile: 'neutral', contrast: scale(-3), vibrance: scale(8), saturation: scale(-5) },
    warm: { temp: scale(14), tint: scale(2), vibrance: scale(7), grading: { shadows: { hue: 218, sat: scale(6) }, highlights: { hue: 40, sat: scale(12) }, blend: 55 } },
    cool: { temp: scale(-14), tint: scale(2), vibrance: scale(5), grading: { shadows: { hue: 205, sat: scale(14) }, highlights: { hue: 42, sat: scale(5) }, blend: 55 } },
    portrait: { profile: 'portrait', texture: scale(-10), clarity: scale(-7), highlights: scale(-12), shadows: scale(6), temp: scale(4) },
    landscape: { profile: 'landscape', texture: scale(14), dehaze: scale(8), vibrance: scale(13), highlights: scale(-14) },
    night: { exposure: scale(-0.3), blacks: scale(-9), highlights: scale(-15), saturation: scale(-6), grading: { shadows: { hue: 226, sat: scale(12) }, highlights: { hue: 35, sat: scale(5) }, blend: 58 } },
    cinematic: { profile: 'flat', contrast: scale(12), highlights: scale(-18), shadows: scale(10), saturation: scale(-8), dehaze: scale(4), vignette: scale(-10), grading: { shadows: { hue: 205, sat: scale(16) }, highlights: { hue: 38, sat: scale(15) }, balance: scale(8), blend: 62 } },
    film: { profile: 'neutral', contrast: scale(8), highlights: scale(-16), shadows: scale(8), saturation: scale(-10), temp: scale(4), grain: scale(14), grainSize: 24, grainRough: 48, vignette: scale(-8) },
    vibrant: { profile: 'vivid', contrast: scale(8), vibrance: scale(22), saturation: scale(5), dehaze: scale(4) },
    muted: { profile: 'neutral', contrast: scale(-4), highlights: scale(-10), shadows: scale(12), vibrance: scale(-8), saturation: scale(-18) },
    monochrome: { contrast: scale(10), highlights: scale(-12), shadows: scale(12), grain: scale(8) },
  };

  const look = adjustments[intent];
  for (const key of SLIDER_KEYS) {
    const offset = look[key];
    if (offset === undefined || key === 'grainSize' || key === 'grainRough') continue;
    const { min, max, digits } = CONTROLS[key];
    look[key] = add(corrected[key], offset, min, max, digits);
  }
  if (look.profile && corrected.profile !== look.profile) look.profileAmount = scale(100);
  if (intent === 'monochrome') {
    look.saturation = corrected.saturation - (corrected.saturation + 100) * Math.min(k, 1);
    if (k >= 1) look.profile = 'monochrome';
  }
  return look;
}

export function smartGradeLookPreset(intent: SmartGradeIntent, intensity: number, look: number): DeepPartialRecipe {
  const amount = clamp(intensity, 0, 150) * clamp(look, 0, 100) / 10000;
  return amount ? intentAdjustments(intent, amount, defaultRecipe()) : {};
}

export function buildSmartGrade(pixels: Pixels, current: Recipe, intent: SmartGradeIntent, intensity = 100, mix: SmartGradeMix = SMART_GRADE_MIX): SmartGradeResult {
  const s = stats(pixels);
  if (!s.count) return { recipe: current, intent, confidence: 0, findings: ['The image did not contain enough readable pixels.'] };
  const k = clamp(intensity, 0, 150) / 100;
  const tone = k * clamp(mix.tone, 0, 100) / 100;
  const color = k * clamp(mix.color, 0, 100) / 100;
  const look = k * clamp(mix.look, 0, 100) / 100;
  const findings: string[] = [];
  const corrections: DeepPartialRecipe = {};
  const linearMid = s.mid <= 0.04045 ? s.mid / 12.92 : ((s.mid + 0.055) / 1.055) ** 2.4;
  const exposure = clamp(Math.log2(0.18 / Math.max(0.01, linearMid)), -1.5, 1.5);
  if (tone) {
    corrections.exposure = add(current.exposure, exposure * 0.55 * tone, -5, 5, 2);
    if (Math.abs(exposure) > 0.35) findings.push(exposure > 0 ? 'Brightening the midtones.' : 'Lowering bright midtones.');
    if (s.clipped > 0.018) { corrections.highlights = add(current.highlights, -24 * tone, -100, 100); findings.push('Protecting bright detail near the highlight limit.'); }
    if (s.crushed > 0.06 && s.mid < 0.48) { corrections.shadows = add(current.shadows, 22 * tone, -100, 100); findings.push('Opening dark areas while keeping the black point stable.'); }
    if (s.spread < 0.55) { corrections.contrast = add(current.contrast, 12 * tone, -100, 100); findings.push('Adding separation because the tonal range is compressed.'); }
    if (s.spread > 0.94) { corrections.contrast = add(current.contrast, -6 * tone, -100, 100); findings.push('Reducing contrast to protect an already wide tonal range.'); }
  }

  const cast = (s.red - s.blue) / Math.max(0.12, s.red + s.blue);
  if (color) {
    corrections.temp = add(current.temp, -cast * 42 * color, -100, 100);
    corrections.tint = add(current.tint, ((s.red + s.blue) / 2 - s.green) * 36 * color, -100, 100);
    if (Math.abs(cast) > 0.08) findings.push(cast > 0 ? 'Cooling a warm color cast.' : 'Warming a cool color cast.');
    if (s.saturation > 0.42) { corrections.saturation = add(current.saturation, -8 * color, -100, 100); findings.push('Restraining broad saturation to avoid harsh color clipping.'); }
    else if (s.saturation < 0.12) { corrections.vibrance = add(current.vibrance, 12 * color, -100, 100); findings.push('Restoring gentle color separation from a low-chroma source.'); }
  }

  const corrected = tone || color ? applyPartial(current, corrections) : current;
  const styled = look ? applyPartial(corrected, intentAdjustments(intent, look, corrected)) : corrected;
  const confidence = Math.round(clamp(72 + (s.count > 10000 ? 12 : 0) - (s.clipped + s.crushed) * 35, 35, 94));
  return {
    recipe: styled,
    intent,
    confidence,
    findings: findings.length ? findings : styled === current ? [] : [
      look ? `${SMART_GRADE_LABELS[intent]} look` : 'Subtle tone and color correction',
    ],
  };
}

export function isSmartGradeProfile(value: string): value is ProfileId {
  return ['color', 'vivid', 'neutral', 'portrait', 'landscape', 'flat', 'monochrome'].includes(value);
}

import type { DeepPartialRecipe } from './recipe';

export type Preset = {
  id: string;
  name: string;
  note: string;
  collection: 'starter' | 'premium' | 'user' | 'imported';
  recipe: DeepPartialRecipe;
  author?: string;
};

export const STARTER_PRESETS: Preset[] = [
  {
    id: 'cinema', name: 'Cinema', note: 'Teal shadows, warm skin, soft roll-off', collection: 'starter',
    recipe: {
      contrast: 18, highlights: -35, shadows: 12, blacks: -8, vibrance: 10, saturation: -8,
      curves: { rgb: [[0, 0.04], [0.25, 0.22], [0.75, 0.8], [1, 0.96]] },
      grading: { shadows: { hue: 195, sat: 38, lum: -4 }, highlights: { hue: 35, sat: 26, lum: 0 }, balance: -10, blend: 60 },
      hsl: [{ h: 0, s: 0, l: 0 }, { h: -4, s: 6, l: 4 }, { h: -10, s: -20, l: 0 }, { h: 30, s: -35, l: -10 }, { h: 0, s: 10, l: 0 }, { h: -8, s: -10, l: -6 }, { h: 0, s: -20, l: 0 }, { h: 0, s: -20, l: 0 }],
      vignette: -18,
    },
  },
  {
    id: 'analog', name: 'Analog', note: 'Lifted blacks, warm cast, gentle grain', collection: 'starter',
    recipe: {
      temp: 8, tint: 4, contrast: -6, highlights: -20, shadows: 18, saturation: -12, vibrance: 6,
      curves: { rgb: [[0, 0.08], [0.3, 0.3], [0.7, 0.74], [1, 0.94]], b: [[0, 0.06], [1, 0.95]] },
      grading: { shadows: { hue: 160, sat: 12, lum: 0 }, midtones: { hue: 40, sat: 8, lum: 0 }, highlights: { hue: 45, sat: 14, lum: 0 }, blend: 70 },
      grain: 28, grainSize: 30, vignette: -10,
    },
  },
  {
    id: 'moody', name: 'Moody', note: 'Dense shadows, muted greens, cool cast', collection: 'starter',
    recipe: {
      temp: -6, exposure: -0.25, contrast: 22, highlights: -40, shadows: -10, blacks: -12, saturation: -20, vibrance: -5,
      curves: { rgb: [[0, 0.03], [0.3, 0.24], [0.7, 0.72], [1, 0.92]] },
      hsl: [{ h: 0, s: -10, l: 0 }, { h: 0, s: -10, l: 0 }, { h: -15, s: -45, l: -15 }, { h: 25, s: -55, l: -25 }, { h: 0, s: -20, l: -10 }, { h: 0, s: -15, l: -15 }, { h: 0, s: -30, l: 0 }, { h: 0, s: -30, l: 0 }],
      grading: { shadows: { hue: 210, sat: 22, lum: -6 }, highlights: { hue: 40, sat: 8, lum: 0 }, balance: -20 },
      vignette: -28,
    },
  },
  {
    id: 'golden-hour', name: 'Golden Hour', note: 'Warm highlights, glowing skin', collection: 'starter',
    recipe: {
      temp: 22, tint: 6, exposure: 0.1, contrast: 8, highlights: -25, shadows: 15, vibrance: 18,
      hsl: [{ h: 0, s: 5, l: 0 }, { h: 4, s: 12, l: 8 }, { h: -8, s: 10, l: 6 }, { h: -20, s: -10, l: 0 }, { h: 0, s: -10, l: 0 }, { h: 0, s: -15, l: 0 }, { h: 0, s: 0, l: 0 }, { h: 0, s: 0, l: 0 }],
      grading: { shadows: { hue: 25, sat: 10, lum: 0 }, midtones: { hue: 35, sat: 10, lum: 0 }, highlights: { hue: 42, sat: 30, lum: 4 }, balance: 15, blend: 60 },
    },
  },
  {
    id: 'editorial', name: 'Editorial', note: 'Clean neutrals, crisp contrast', collection: 'starter',
    recipe: {
      contrast: 14, highlights: -15, shadows: 6, whites: 10, blacks: -6, saturation: -10, vibrance: 4,
      curves: { rgb: [[0, 0], [0.25, 0.22], [0.75, 0.79], [1, 1]] },
      hsl: [{ h: 0, s: -10, l: 0 }, { h: 0, s: -5, l: 6 }, { h: 0, s: -25, l: 0 }, { h: 0, s: -30, l: 0 }, { h: 0, s: -20, l: 0 }, { h: 0, s: -10, l: 0 }, { h: 0, s: -20, l: 0 }, { h: 0, s: -20, l: 0 }],
    },
  },
  {
    id: 'noir', name: 'Noir', note: 'Monochrome, deep blacks, bright whites', collection: 'starter',
    recipe: {
      saturation: -100, contrast: 35, highlights: -20, shadows: -5, whites: 18, blacks: -22,
      curves: { rgb: [[0, 0], [0.22, 0.16], [0.6, 0.66], [1, 1]] },
      vignette: -30, grain: 18, grainSize: 22,
    },
  },
];

export const PREMIUM_PRESETS: Preset[] = [
  {
    id: 'polar', name: 'Polar', note: 'Icy blues, clean whites, crisp winter contrast', collection: 'premium',
    recipe: { temp: -18, tint: 3, exposure: 0.12, contrast: 18, highlights: -28, shadows: 14, whites: 12, blacks: -10, vibrance: 12, saturation: -6, grading: { shadows: { hue: 215, sat: 28 }, highlights: { hue: 195, sat: 12 }, balance: -12 }, hsl: [{ h: 0, s: -8, l: 0 }, { h: 0, s: -12, l: 2 }, { h: -8, s: -4, l: 4 }, { h: -10, s: -24, l: 8 }, { h: 0, s: 5, l: 4 }, { h: -12, s: 22, l: 4 }, { h: 0, s: 12, l: 0 }, { h: 0, s: 8, l: 0 }] },
  },
  {
    id: 'velvet', name: 'Velvet', note: 'Soft contrast, rich reds, polished evening color', collection: 'premium',
    recipe: { exposure: 0.08, contrast: 12, highlights: -32, shadows: 22, blacks: -8, temp: 5, tint: 8, vibrance: 18, saturation: -4, curves: { rgb: [[0, 0.03], [0.25, 0.2], [0.72, 0.78], [1, 0.97]] }, grading: { shadows: { hue: 275, sat: 18 }, midtones: { hue: 15, sat: 8 }, highlights: { hue: 42, sat: 18 }, balance: 8 }, grain: 8, vignette: -14 },
  },
  {
    id: 'sage-film', name: 'Sage Film', note: 'Muted greens, warm highlights, restrained film grain', collection: 'premium',
    recipe: { temp: 9, tint: -4, contrast: 6, highlights: -24, shadows: 16, blacks: 4, vibrance: 8, saturation: -18, curves: { rgb: [[0, 0.07], [0.3, 0.3], [0.7, 0.73], [1, 0.94]], g: [[0, 0.02], [1, 0.96]] }, hsl: [{ h: 0, s: -8, l: 0 }, { h: 4, s: 10, l: 4 }, { h: -12, s: -24, l: 0 }, { h: 18, s: -42, l: -8 }, { h: 0, s: -12, l: 0 }, { h: -6, s: -12, l: 0 }, { h: 0, s: -14, l: 0 }, { h: 0, s: -12, l: 0 }], grading: { shadows: { hue: 145, sat: 14 }, highlights: { hue: 42, sat: 20 }, blend: 65 }, grain: 16, grainSize: 24 },
  },
  {
    id: 'neon-night', name: 'Neon Night', note: 'Electric blues and magenta with protected highlights', collection: 'premium',
    recipe: { exposure: -0.18, contrast: 26, highlights: -46, shadows: 8, blacks: -18, temp: -8, tint: 18, vibrance: 28, saturation: 8, grading: { shadows: { hue: 225, sat: 38, lum: -5 }, midtones: { hue: 285, sat: 18 }, highlights: { hue: 32, sat: 22 }, balance: -18 }, vignette: -22 },
  },
  {
    id: 'desert-light', name: 'Desert Light', note: 'Warm sand, open shadows, luminous skin tones', collection: 'premium',
    recipe: { temp: 26, tint: 4, exposure: 0.2, contrast: 10, highlights: -36, shadows: 30, whites: 8, blacks: -5, vibrance: 22, saturation: -6, hsl: [{ h: 0, s: 4, l: 0 }, { h: 3, s: 10, l: 8 }, { h: -6, s: 18, l: 8 }, { h: -18, s: -18, l: 4 }, { h: 0, s: -6, l: 2 }, { h: -10, s: -22, l: 0 }, { h: 0, s: -12, l: 0 }, { h: 0, s: -10, l: 0 }], grading: { shadows: { hue: 32, sat: 10 }, highlights: { hue: 38, sat: 24, lum: 3 }, balance: 18, blend: 58 } },
  },
];

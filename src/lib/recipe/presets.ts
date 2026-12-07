import type { DeepPartialRecipe } from './recipe';

export type Preset = {
  id: string;
  name: string;
  note: string;
  collection: 'starter' | 'user' | 'imported';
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

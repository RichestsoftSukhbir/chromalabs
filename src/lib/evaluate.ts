'use client';

// Scores a learner's edit by measuring rendered pixels, not by comparing slider values,
// so any route to the right result counts.

import { createEngine } from '@/lib/engine/create';
import { Engine, bakeRecipe, type ImageSource } from '@/lib/engine/engine';
import { chroma, compareImages, imageStats, srgbToLab, type ImageStats } from '@/lib/color/metrics';
import { normalize, type Recipe } from '@/lib/recipe/recipe';
import { loadScene } from '@/lib/scenes';
import { scoreFromDeltaE, type Activity, type Measures } from '@/content/activities';

export const EVAL_EDGE = 320;

export type Reference = {
  px: Uint8Array; w: number; h: number;
  stats: ImageStats;
  /** a viewable image of the reference */
  url: string;
};

/** neutral: pixel indices that are grey in the reference, used to judge white balance */
export type Prepared = { start: ImageSource; reference: Reference; neutral: number[]; neutralChroma: number };

/** Pixels that read as grey in the reference: low chroma, away from clipped ends. */
function findNeutrals(px: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < px.length; i += 4) {
    const lab = srgbToLab(px[i], px[i + 1], px[i + 2]);
    if (lab[0] > 25 && lab[0] < 90 && chroma(lab) < 5) out.push(i);
  }
  return out;
}

const meanChroma = (px: Uint8Array, idx: number[]) =>
  idx.length ? idx.reduce((s, i) => s + chroma(srgbToLab(px[i], px[i + 1], px[i + 2])), 0) / idx.length : 0;

function toUrl(px: Uint8Array, w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer), w, h), 0, 0);
  return c.toDataURL('image/jpeg', 0.88);
}

export async function prepareActivity(a: Activity): Promise<Prepared> {
  const scene = await loadScene(a.scene);
  const start = a.problem ? await bakeRecipe(scene, normalize(a.problem)) : scene;

  const c = document.createElement('canvas');
  const e = createEngine(c);
  try {
    if (a.referenceFromSolution) { e.setImage(start); e.setRecipe(normalize(a.solution)); }
    else { e.setImage(scene); e.setRecipe(normalize(a.target)); }
    const small = e.renderSmall(EVAL_EDGE);
    const neutral = findNeutrals(small.px);
    const view = e.renderSmall(1200);
    return {
      start,
      reference: { px: small.px, w: small.w, h: small.h, stats: imageStats(small.px), url: toUrl(view.px, view.w, view.h) },
      neutral,
      neutralChroma: meanChroma(small.px, neutral),
    };
  } finally {
    e.dispose();
  }
}

export function measure(engine: Engine, recipe: Recipe, prepared: Prepared): Measures {
  engine.setRecipe(recipe);
  const { px, w, h } = engine.renderSmall(EVAL_EDGE);
  if (w !== prepared.reference.w || h !== prepared.reference.h) throw new Error('Reference size mismatch');
  // how colored the reference's grey areas have become in the learner's render
  const neutralChroma = meanChroma(px, prepared.neutral);
  return {
    deltaE: compareImages(px, prepared.reference.px),
    stats: imageStats(px),
    targetStats: prepared.reference.stats,
    neutralChroma,
    targetNeutralChroma: prepared.neutralChroma,
    recipe,
  };
}

export type Evaluation = { measures: Measures; met: boolean[]; score: number; passed: boolean };

export function evaluate(a: Activity, m: Measures): Evaluation {
  const met = a.goals.map((g) => g.test(m));
  const score = scoreFromDeltaE(m.deltaE.mean);
  return { measures: m, met, score, passed: met.every(Boolean) };
}

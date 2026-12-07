import { describe, expect, it } from 'vitest';
import { applyPartial, blendRecipes, changedKeys, defaultRecipe, normalize } from '@/lib/recipe/recipe';
import { createHistory, pushHistory, goTo } from '@/lib/recipe/history';
import { explain } from '@/lib/recipe/explain';
import { fromChromaFile, toChromaFile } from '@/lib/recipe/files';
import { STARTER_PRESETS } from '@/lib/recipe/presets';

describe('recipe', () => {
  it('normalizes untrusted input: clamps, drops junk, keeps defaults', () => {
    const r = normalize({ exposure: 99, contrast: '12', temp: 'warm', hsl: [{ h: 500 }], curves: { rgb: [[0, 0], ['x', 1], [2, -1]] }, grading: { shadows: { hue: 725, sat: 140 } } });
    expect(r.exposure).toBe(5);
    expect(r.contrast).toBe(12);
    expect(r.temp).toBe(0);
    expect(r.hsl[0].h).toBe(100);
    expect(r.curves.rgb).toEqual([[0, 0], [1, 0]]);
    expect(r.grading.shadows).toEqual({ hue: 5, sat: 100, lum: 0 });
  });

  it('applies a partial preset without touching other fields', () => {
    const base = { ...defaultRecipe(), exposure: 0.5 };
    const r = applyPartial(base, { contrast: 20 });
    expect(r.exposure).toBe(0.5);
    expect(r.contrast).toBe(20);
  });

  it('blends preset amount parameter by parameter', () => {
    const target = applyPartial(defaultRecipe(), { contrast: 40, grading: { shadows: { hue: 200, sat: 40 } } });
    const half = blendRecipes(defaultRecipe(), target, 0.5);
    expect(half.contrast).toBe(20);
    expect(half.grading.shadows.sat).toBe(20);
    expect(half.grading.shadows.hue).toBe(200);
  });

  it('every starter preset loads and explains itself', () => {
    for (const p of STARTER_PRESETS) {
      const r = applyPartial(defaultRecipe(), p.recipe);
      expect(changedKeys(r).length).toBeGreaterThan(0);
      expect(explain(r).length).toBeGreaterThan(0);
    }
  });

  it('round-trips through a .chroma file', () => {
    const r = applyPartial(defaultRecipe(), STARTER_PRESETS[0].recipe);
    const back = fromChromaFile(toChromaFile('Test', r));
    expect(back.name).toBe('Test');
    expect(back.recipe).toEqual(r);
    expect(() => fromChromaFile('{"hello":1}')).toThrow();
    expect(() => fromChromaFile('not json')).toThrow();
  });
});

describe('history', () => {
  it('pushes, undoes, and truncates the redo branch', () => {
    let h = createHistory(defaultRecipe());
    h = pushHistory(h, 'Exposure', { ...defaultRecipe(), exposure: 1 }, 0);
    h = pushHistory(h, 'Contrast', { ...defaultRecipe(), exposure: 1, contrast: 10 }, 10_000);
    expect(h.entries.length).toBe(3);
    h = goTo(h, 1);
    h = pushHistory(h, 'Shadows', { ...defaultRecipe(), exposure: 1, shadows: 5 }, 20_000);
    expect(h.entries.map((e) => e.label)).toEqual(['Original', 'Exposure', 'Shadows']);
  });

  it('merges rapid nudges of the same control', () => {
    let h = createHistory(defaultRecipe());
    h = pushHistory(h, 'Exposure', { ...defaultRecipe(), exposure: 0.1 }, 1000);
    h = pushHistory(h, 'Exposure', { ...defaultRecipe(), exposure: 0.2 }, 1500);
    expect(h.entries.length).toBe(2);
    expect(h.entries[1].recipe.exposure).toBe(0.2);
  });

  it('ignores no-op commits', () => {
    const h = createHistory(defaultRecipe());
    expect(pushHistory(h, 'Nothing', defaultRecipe())).toBe(h);
  });
});

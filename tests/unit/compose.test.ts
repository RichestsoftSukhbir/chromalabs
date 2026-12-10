import { describe, expect, it } from 'vitest';
import { adjuster, applyAdjustment, curveLut, defaultAdjustment, runFilter, ADJUSTMENTS } from '@/lib/compose/adjust';
import { combine, expand, invert, quickSelect, wand } from '@/lib/compose/selection';
import { matchStyle, readScene, sceneFeatures, suggestGrades, FEATURE_NAMES } from '@/lib/brain';
import { defaultRecipe } from '@/lib/recipe/recipe';
import { Spacer } from '@/lib/compose/paint';
import { brushForTool, useCompose } from '@/lib/compose/store';

describe('Compose brush settings', () => {
  it('preserves the brush tip and spacing for painting and uses fixed tips for healing tools', () => {
    const opts = { ...useCompose.getState().opts, tip: 'square' as const, hardness: 25, spacing: 70, flow: 30 };
    expect(brushForTool('brush', opts)).toMatchObject({ tip: 'square', hardness: 25, spacing: 70, flow: 30 });
    expect(brushForTool('eraser', opts)).toMatchObject({ tip: 'square', spacing: 70 });
    expect(brushForTool('pencil', opts)).toMatchObject({ tip: 'square', hardness: 100 });
    expect(brushForTool('spot-heal', opts)).toMatchObject({ tip: 'round', hardness: 90, flow: 100 });
  });

  it('places dabs at equal intervals across consecutive pointer events', () => {
    const spacer = new Spacer(10);
    expect(spacer.points(0, 0)).toEqual([{ x: 0, y: 0 }]);
    expect(spacer.points(6, 0)).toEqual([]);
    expect(spacer.points(29, 0)).toEqual([{ x: 10, y: 0 }, { x: 20, y: 0 }]);
    expect(spacer.points(30, 0)).toEqual([{ x: 30, y: 0 }]);
  });
});

describe('adjustments', () => {
  it('every adjustment is the identity at its defaults, except the ones that always change pixels', () => {
    const always = new Set(['invert', 'posterize', 'threshold', 'gradientMap', 'bw', 'photoFilter']);
    for (const { kind } of ADJUSTMENTS) {
      if (always.has(kind)) continue;
      const f = adjuster(defaultAdjustment(kind));
      for (const [r, g, b] of [[10, 120, 240], [200, 200, 200], [90, 30, 60]]) {
        const [R, G, B] = f(r, g, b);
        expect(Math.abs(R - r) + Math.abs(G - g) + Math.abs(B - b), kind).toBeLessThan(4);
      }
    }
  });
  it('curve tables pass through their points and stay monotone', () => {
    const lut = curveLut([[0, 0], [64, 40], [192, 220], [255, 255]]);
    expect(lut[64]).toBe(40);
    expect(lut[192]).toBe(220);
    for (let i = 1; i < 256; i++) expect(lut[i]).toBeGreaterThanOrEqual(lut[i - 1]);
  });
  it('respects a weight mask and opacity', () => {
    const px = new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 255]);
    applyAdjustment(px, { kind: 'invert' }, new Uint8Array([255, 0]), 0.5);
    expect(px[0]).toBe(128);
    expect(px[4]).toBe(100);
  });
});

describe('filters', () => {
  it('gaussian blur keeps a flat image flat and its alpha', () => {
    const w = 20, h = 12, px = new Uint8ClampedArray(w * h * 4).fill(180);
    const out = runFilter('gaussian', px, w, h, { radius: 6 });
    expect(Math.max(...out)).toBeLessThanOrEqual(181);
    expect(Math.min(...out)).toBeGreaterThanOrEqual(179);
  });
  it('mosaic makes uniform cells', () => {
    const w = 8, h = 8, px = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { px[i * 4] = i * 4; px[i * 4 + 3] = 255; }
    const out = runFilter('mosaic', px, w, h, { size: 4 });
    expect(out[0]).toBe(out[(3 * w + 3) * 4]);
  });
});

describe('selections', () => {
  const sel = (bits: number[]) => ({ data: new Uint8Array(bits.map((b) => b * 255)), width: bits.length, height: 1 });
  it('combines with add, subtract and intersect', () => {
    const a = sel([1, 1, 0, 0]), b = sel([0, 1, 1, 0]);
    expect([...combine(a, b, 'add')!.data]).toEqual([255, 255, 255, 0]);
    expect([...combine(a, b, 'subtract')!.data]).toEqual([255, 0, 0, 0]);
    expect([...combine(a, b, 'intersect')!.data]).toEqual([0, 255, 0, 0]);
    expect(combine(null, b, 'subtract')).toBeNull();
  });
  it('inverts and grows', () => {
    expect([...invert(sel([1, 0, 0]), 3, 1)!.data]).toEqual([0, 255, 255]);
    const grown = expand({ data: new Uint8Array(25).map((_, i) => (i === 12 ? 255 : 0)), width: 5, height: 5 }, 1);
    expect(grown.data[11]).toBe(255);
    expect(grown.data[0]).toBe(0);
  });
  it('magic wand stays inside connected similar colour', () => {
    // red | blue | red
    const w = 9, h = 3, px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; const blue = x >= 3 && x < 6; px.set(blue ? [0, 0, 255, 255] : [255, 0, 0, 255], i); }
    const s = wand(px, w, h, 0, 0, 20, true);
    expect(s.data[1 * w + 2]).toBe(255);
    expect(s.data[1 * w + 4]).toBe(0);
    expect(s.data[1 * w + 8]).toBe(0);
    expect(wand(px, w, h, 0, 0, 20, false).data[1 * w + 8]).toBe(255);
  });
  it('quick select grows into the brushed colour only', () => {
    const w = 40, h = 20, px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(x < 20 ? [200, 60, 40, 255] : [30, 90, 200, 255], (y * w + x) * 4);
    const s = quickSelect(px, w, h, [{ x: 8, y: 10 }], 3);
    expect(s.data[10 * w + 15]).toBe(255);
    expect(s.data[10 * w + 30]).toBe(0);
  });
});

describe('brain', () => {
  function photo(paint: (x: number, y: number) => [number, number, number]) {
    const w = 96, h = 64, data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { data.set([...paint(x, y), 255], (y * w + x) * 4); }
    return { data, width: w, height: h };
  }
  const noise = (x: number, y: number) => ((x * 7919 + y * 104729) % 23) - 11;
  it('reads a landscape and suggests a landscape grade', () => {
    const f = sceneFeatures(photo((x, y) => (y < 28 ? [110, 160, 230] : [50 + noise(x, y) * 2, 110 + noise(x, y) * 3, 40])));
    expect(f).toHaveLength(FEATURE_NAMES.length);
    expect(readScene(f).map((t) => t.id)).toContain('landscape');
    expect(suggestGrades(f, defaultRecipe()).map((s) => s.id)).toContain('landscape');
  });
  it('reads a dark frame as night', () => {
    const f = sceneFeatures(photo((x, y) => [12 + noise(x, y), 14, 22]));
    expect(readScene(f)[0].id).toBe('night');
  });
  it('style memory picks the closest edited photo', () => {
    const near = defaultRecipe(); near.contrast = 40;
    const far = defaultRecipe(); far.contrast = -40;
    const f = [0.5, 0.05, 0.5, 0.9, 0.85, 0.3, 4, 1, 0.2, 0, 0.3, 0.6, 0.1, 0];
    const match = matchStyle(f, [
      { id: 'a', name: 'Near', features: f.map((v) => v * 1.02), recipe: near },
      { id: 'b', name: 'Far', features: f.map((v, i) => (i === 0 ? 0.1 : v * 3)), recipe: far },
    ], defaultRecipe(), 2)!;
    expect(match.neighbours[0].memory.id).toBe('a');
    expect(match.recipe.contrast).toBeGreaterThan(0);
  });
});

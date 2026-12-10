import { describe, expect, it } from 'vitest';
import { autoStraighten, autoTone, dHash, exposureFusion, groupDuplicates, hamming, sharpness, type Pixels } from '@/lib/analysis';
import { outToSource, sourceToOut } from '@/lib/engine/geometry';
import { defaultRecipe, fitCropToRotation, normalize, outputSize, pickGroups } from '@/lib/recipe/recipe';
import { evalParametric } from '@/lib/engine/curves';
import { exportDims, fileNameFrom } from '@/lib/export';
import { UNITS } from '@/content/course';
import { getActivity, ALL_ACTIVITIES } from '@/content/activities';
import { SCENES } from '@/lib/scenes';

function img(w: number, h: number, f: (x: number, y: number) => [number, number, number]): Pixels {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = f(x, y); data.set([r, g, b, 255], (y * w + x) * 4); }
  return { data, width: w, height: h };
}

describe('analysis', () => {
  const grad = img(64, 48, (x) => [x * 4, x * 4, x * 4]);
  it('hashes are stable and near for similar images', () => {
    const a = dHash(grad), b = dHash(img(64, 48, (x) => [x * 4 + 3, x * 4 + 3, x * 4 + 3]));
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(hamming(a, b)).toBeLessThanOrEqual(4);
    expect(groupDuplicates([{ id: '1', dhash: a }, { id: '2', dhash: b }, { id: '3', dhash: 'ffffffffffffffff' }])).toHaveLength(1);
  });
  it('scores a checkerboard sharper than a flat field', () => {
    expect(sharpness(img(32, 32, (x, y) => ((x + y) % 2 ? [255, 255, 255] : [0, 0, 0])))).toBeGreaterThan(sharpness(img(32, 32, () => [128, 128, 128])));
  });
  it('auto tone brightens a dark image', () => {
    expect(autoTone(img(32, 32, () => [20, 20, 20])).exposure).toBeGreaterThan(0.5);
  });
  it('finds the tilt of a slanted horizon', () => {
    const tilt = Math.tan((4 * Math.PI) / 180);
    // anti-aliased edge, like a real horizon
    const p = img(200, 120, (x, y) => { const d = y - (60 + (x - 100) * tilt); const t = Math.min(1, Math.max(0, d / 2 + 0.5)); const v = 220 - t * 190; return [v, v, v]; });
    expect(Math.abs(Math.abs(autoStraighten(p)) - 4)).toBeLessThan(1.5);
  });
  it('exposure fusion picks the well-exposed frame', () => {
    const dark = img(16, 16, () => [10, 10, 10]), mid = img(16, 16, () => [128, 120, 110]);
    const out = exposureFusion([dark, mid]);
    expect(out[0]).toBeGreaterThan(90);
  });
});

describe('geometry', () => {
  it('round-trips output ↔ source through crop, straighten and perspective', () => {
    const r = normalize({ straighten: 7, geoVertical: 30, lensDistortion: 20, crop: { x: 0.1, y: 0.05, w: 0.7, h: 0.8, quarter: 1, flipH: true } });
    for (const p of [[0.2, 0.3], [0.5, 0.5], [0.8, 0.9]] as [number, number][]) {
      const s = outToSource(p, r, 3000, 2000);
      const back = sourceToOut(s, r, 3000, 2000);
      expect(back[0]).toBeCloseTo(p[0], 4);
      expect(back[1]).toBeCloseTo(p[1], 4);
    }
  });
  it('quarter turns swap output dimensions', () => {
    expect(outputSize(3000, 2000, { ...defaultRecipe().crop, quarter: 1 })).toEqual([2000, 3000]);
  });
  it('shrinks the crop to stay inside a rotated frame', () => {
    const c = fitCropToRotation(defaultRecipe().crop, 10, 3000, 2000);
    expect(c.w).toBeLessThan(1);
    expect(c.x).toBeGreaterThan(0);
  });
});

describe('recipe v2', () => {
  it('loads first-version recipes and keeps new defaults', () => {
    const r = normalize({ exposure: 1, grading: { shadows: { hue: 200, sat: 20 } } });
    expect(r.exposure).toBe(1);
    expect(r.masks).toEqual([]);
    expect(r.grading.global.sat).toBe(0);
    expect(r.profile).toBe('color');
  });
  it('sanitises masks and spots', () => {
    const r = normalize({ masks: [{ kind: 'radial', adjust: { exposure: 99 } }, 'junk'], spots: [{ x: 2, y: -1, r: 9 }] });
    expect(r.masks).toHaveLength(1);
    expect(r.masks[0].adjust.exposure).toBe(4);
    expect(r.spots[0]).toMatchObject({ x: 1, y: 0, r: 0.25, kind: 'heal' });
  });
  it('copies only chosen setting groups', () => {
    const from = normalize({ exposure: 2, vignette: -40 }), to = defaultRecipe();
    const out = pickGroups(from, to, ['effects']);
    expect(out.vignette).toBe(-40);
    expect(out.exposure).toBe(0);
  });
  it('parametric curve keeps black and white fixed', () => {
    const f = evalParametric({ highlights: 80, lights: 50, darks: -50, shadows: -80, split1: 25, split2: 50, split3: 75 });
    expect(f(0)).toBe(0);
    expect(f(1)).toBe(1);
    expect(f(0.85)).toBeGreaterThan(0.85);
  });
});

describe('export helpers', () => {
  it('sizes without upscaling', () => {
    expect(exportDims(4000, 3000, 'long', 2000)).toEqual([2000, 1500]);
    expect(exportDims(4000, 3000, 'long', 9000)).toEqual([4000, 3000]);
    expect(exportDims(4000, 3000, 'percent', 50)).toEqual([2000, 1500]);
  });
  it('fills file name templates safely', () => {
    expect(fileNameFrom('{name}-{n}', 'trip/day:1', 4)).toBe('trip-day-1-005');
  });
});

describe('course content', () => {
  it('every unit links to a real practice task on a real sample', () => {
    for (const u of UNITS) {
      const a = getActivity(u.practice);
      expect(a, u.id).toBeTruthy();
      expect(SCENES.some((s) => s.id === a!.scene), a!.id).toBe(true);
      expect(u.learn.length).toBeGreaterThan(1);
      for (const q of u.quiz) expect(q.answer).toBeLessThan(q.options.length);
    }
    for (const a of ALL_ACTIVITIES) expect(SCENES.some((s) => s.id === a.scene), a.id).toBe(true);
  });
});

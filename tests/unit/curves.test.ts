import { describe, expect, it } from 'vitest';
import { blendCurves, buildCurveLUT, evalCurve, identityCurve, isIdentity } from '@/lib/engine/curves';

describe('curves', () => {
  it('identity maps every value to itself', () => {
    const f = evalCurve(identityCurve());
    for (const x of [0, 0.1, 0.5, 0.9, 1]) expect(f(x)).toBeCloseTo(x, 6);
    expect(isIdentity(identityCurve())).toBe(true);
  });

  it('passes through its control points and never overshoots between them', () => {
    const pts: [number, number][] = [[0, 0], [0.25, 0.1], [0.5, 0.5], [0.75, 0.95], [1, 1]];
    const f = evalCurve(pts);
    for (const [x, y] of pts) expect(f(x)).toBeCloseTo(y, 6);
    for (let i = 0; i < 100; i++) {
      const x = i / 100, y = f(x);
      expect(y).toBeGreaterThanOrEqual(-1e-9);
      expect(y).toBeLessThanOrEqual(1 + 1e-9);
      if (i) expect(y).toBeGreaterThanOrEqual(f((i - 1) / 100) - 1e-9); // monotone input stays monotone
    }
  });

  it('folds the master curve into each channel of the LUT', () => {
    const inv: [number, number][] = [[0, 1], [1, 0]];
    const lut = buildCurveLUT({ rgb: inv, r: identityCurve(), g: identityCurve(), b: identityCurve() });
    expect(lut.length).toBe(1024);
    expect([lut[0], lut[1], lut[2]]).toEqual([255, 255, 255]);
    expect([lut[255 * 4], lut[255 * 4 + 1]]).toEqual([0, 0]);
  });

  it('blends between two curves', () => {
    const mid = blendCurves(identityCurve(), [[0, 0.2], [1, 0.8]], 0.5);
    const f = evalCurve(mid);
    expect(f(0)).toBeCloseTo(0.1, 5);
    expect(f(1)).toBeCloseTo(0.9, 5);
  });
});

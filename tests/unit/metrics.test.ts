import { describe, expect, it } from 'vitest';
import { compareImages, deltaE2000, imageStats, srgbToLab, type Lab } from '@/lib/color/metrics';

// Reference pairs from Sharma, Wu & Dalal (2005), "The CIEDE2000 Color-Difference Formula"
const SHARMA: [Lab, Lab, number][] = [
  [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
  [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
  [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
  [[50, 0, 0], [50, -1, 2], 2.3669],
  [[50, 2.49, -0.001], [50, -2.49, 0.0009], 7.1792],
  [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
  [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373],
  [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082],
];

describe('colour metrics', () => {
  it.each(SHARMA)('CIEDE2000 %j vs %j = %d', (a, b, expected) => {
    expect(deltaE2000(a, b)).toBeCloseTo(expected, 3);
  });

  it('converts sRGB white and black to Lab', () => {
    const w = srgbToLab(255, 255, 255), k = srgbToLab(0, 0, 0);
    expect(w[0]).toBeCloseTo(100, 1);
    expect(Math.abs(w[1]) + Math.abs(w[2])).toBeLessThan(0.05);
    expect(k[0]).toBeCloseTo(0, 5);
  });

  it('compares and measures images', () => {
    const a = new Uint8Array([128, 128, 128, 255, 255, 255, 255, 255]);
    const b = new Uint8Array([128, 128, 128, 255, 0, 0, 0, 255]);
    expect(compareImages(a, a).mean).toBe(0);
    expect(compareImages(a, b).max).toBeGreaterThan(90);
    const s = imageStats(b);
    expect(s.clipLo).toBe(0.5);
  });
});

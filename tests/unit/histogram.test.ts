import { describe, expect, it } from 'vitest';
import { HISTOGRAM_BINS, photoHistogram } from '@/lib/color/histogram';

describe('photo exposure histogram', () => {
  it('counts near-black and near-white pixels without treating a clipped color channel as white', () => {
    const result = photoHistogram(new Uint8ClampedArray([
      0, 1, 2, 255,
      253, 254, 255, 255,
      255, 0, 0, 255,
      0, 0, 0, 0,
    ]));
    expect(result.pixels).toBe(3);
    expect(result.shadows).toBeCloseTo(1 / 3);
    expect(result.highlights).toBeCloseTo(1 / 3);
    expect(result.channels.red[HISTOGRAM_BINS - 1]).toBe(2);
    expect(result.channels.luma.reduce((sum, bin) => sum + bin, 0)).toBe(3);
  });

  it('returns finite measurements for a fully transparent image', () => {
    const result = photoHistogram(new Uint8Array([255, 255, 255, 0]));
    expect([result.pixels, result.shadows, result.highlights]).toEqual([0, 0, 0]);
  });
});

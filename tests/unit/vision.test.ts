import { describe, expect, it } from 'vitest';
import { contentAwareFill, labStats, selectSky, selectSubject, transferColor, type Img } from '@/lib/vision';

function image(w: number, h: number, paint: (x: number, y: number) => [number, number, number]): Img {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = paint(x, y);
    const i = (y * w + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  }
  return { data, width: w, height: h };
}

const noise = (x: number, y: number) => ((x * 73856093) ^ (y * 19349663)) % 17 - 8;

describe('selectSubject', () => {
  it('finds a coloured object on a plain background', () => {
    const img = image(240, 160, (x, y) => (Math.hypot(x - 120, y - 84) < 40 ? [200, 60, 50] : [96 + noise(x, y), 104 + noise(x, y), 110 + noise(x, y)]));
    const m = selectSubject(img);
    expect(m.data[84 * 240 + 120]).toBeGreaterThan(0.8);
    expect(m.data[10 * 240 + 10]).toBeLessThan(0.2);
    expect(m.data[150 * 240 + 230]).toBeLessThan(0.2);
  });
});

describe('selectSky', () => {
  it('selects a smooth sky above textured ground', () => {
    const img = image(200, 150, (x, y) => (y < 70 ? [120 + y / 2, 170 + y / 3, 235] : [60 + noise(x, y) * 3, 90 + noise(x + 3, y) * 3, 40]));
    const m = selectSky(img);
    expect(m.data[20 * 200 + 100]).toBeGreaterThan(0.8);
    expect(m.data[120 * 200 + 100]).toBeLessThan(0.2);
  });
});

describe('contentAwareFill', () => {
  it('continues a pattern across a hole', () => {
    const stripes = (x: number): [number, number, number] => (Math.floor(x / 6) % 2 ? [220, 220, 220] : [30, 30, 30]);
    const img = image(120, 90, (x) => stripes(x));
    const hole = new Uint8Array(120 * 90);
    for (let y = 35; y < 55; y++) for (let x = 50; x < 70; x++) { hole[y * 120 + x] = 1; img.data.set([255, 0, 0], (y * 120 + x) * 4); }
    const out = contentAwareFill(img, hole);
    let error = 0, n = 0;
    for (let y = 35; y < 55; y++) for (let x = 50; x < 70; x++) {
      const i = (y * 120 + x) * 4;
      expect(out[i + 1]).toBeCloseTo(out[i], -1); // no red left
      n++;
      error += Math.abs(out[i] - out[i + 2]);
    }
    expect(error / n).toBeLessThan(10);
  });
});

describe('transferColor', () => {
  it('moves the colour average toward the reference', () => {
    const warm = image(40, 40, (x, y) => [180 + noise(x, y), 120, 80]);
    const cool = image(40, 40, (x, y) => [80 + noise(x, y), 120, 180]);
    const a = labStats(warm), b = labStats(cool);
    const out = transferColor(warm, a, b);
    const matched = labStats({ data: out, width: 40, height: 40 });
    expect(Math.abs(matched.mean[2] - b.mean[2])).toBeLessThan(4);
  });
});

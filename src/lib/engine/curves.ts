// Tone curves: monotone cubic interpolation (Fritsch–Carlson), so curves never overshoot.
// A curve is a sorted list of [x, y] points in 0..1.

export type CurvePoint = [number, number];
export type Curve = CurvePoint[];
export type CurveSet = { rgb: Curve; r: Curve; g: Curve; b: Curve };
export type CurveChannel = keyof CurveSet;

export const identityCurve = (): Curve => [[0, 0], [1, 1]];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function evalCurve(points: Curve): (x: number) => number {
  const n = points.length;
  if (n < 2) return () => 0;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const d: number[] = [];
  const m: number[] = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / Math.max(xs[i + 1] - xs[i], 1e-6));
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/** 256 RGBA entries; the master curve is folded into each channel. */
export function buildCurveLUT(curves: CurveSet): Uint8Array {
  const master = evalCurve(curves.rgb), fr = evalCurve(curves.r), fg = evalCurve(curves.g), fb = evalCurve(curves.b);
  const lut = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const mv = clamp01(master(i / 255));
    lut[i * 4] = Math.round(clamp01(fr(mv)) * 255);
    lut[i * 4 + 1] = Math.round(clamp01(fg(mv)) * 255);
    lut[i * 4 + 2] = Math.round(clamp01(fb(mv)) * 255);
    lut[i * 4 + 3] = 255;
  }
  return lut;
}

export const isIdentity = (pts: Curve) =>
  pts.length === 2 && pts[0][0] === 0 && pts[0][1] === 0 && pts[1][0] === 1 && pts[1][1] === 1;

/** Blend two curves by resampling both at their combined x positions. */
export function blendCurves(a: Curve, b: Curve, t: number): Curve {
  if (t <= 0) return a.map((p) => [...p] as CurvePoint);
  if (t >= 1) return b.map((p) => [...p] as CurvePoint);
  const xs = [...new Set([...a, ...b].map((p) => +p[0].toFixed(4)))].sort((p, q) => p - q);
  const fa = evalCurve(a), fb = evalCurve(b);
  return xs.map((x) => [x, clamp01(fa(x) + (fb(x) - fa(x)) * t)]);
}

export type Parametric = { highlights: number; lights: number; darks: number; shadows: number; split1: number; split2: number; split3: number };

/**
 * Region-based (parametric) curve, values −100..100 and splits 0..100.
 * Each region gets a smooth bump centred on it; the result stays monotone for the slider ranges used.
 */
export function evalParametric(p: Parametric): (x: number) => number {
  const s1 = p.split1 / 100, s2 = Math.max(s1 + 0.02, p.split2 / 100), s3 = Math.max(s2 + 0.02, p.split3 / 100);
  const regions: [number, number, number][] = [
    [0, s1, p.shadows], [s1, s2, p.darks], [s2, s3, p.lights], [s3, 1, p.highlights],
  ];
  return (x: number) => {
    let y = x;
    for (const [a, b, amt] of regions) {
      if (!amt) continue;
      const c = (a + b) / 2, half = Math.max(0.04, (b - a) / 2 + 0.12);
      const t = Math.max(0, 1 - Math.abs(x - c) / half);
      const bump = t * t * (3 - 2 * t);
      // fade the bump at the ends so black stays black and white stays white
      y += (amt / 100) * 0.18 * bump * Math.min(1, x * 8, (1 - x) * 8);
    }
    return clamp01(y);
  };
}

export const isIdentityParametric = (p: Parametric) => !p.highlights && !p.lights && !p.darks && !p.shadows;

/** Parametric then point curves, folded into one 256-entry RGBA lookup. */
export function buildToneLUT(curves: CurveSet, p: Parametric): Uint8Array {
  const par = evalParametric(p);
  const master = evalCurve(curves.rgb), fr = evalCurve(curves.r), fg = evalCurve(curves.g), fb = evalCurve(curves.b);
  const lut = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const mv = clamp01(master(par(i / 255)));
    lut[i * 4] = Math.round(clamp01(fr(mv)) * 255);
    lut[i * 4 + 1] = Math.round(clamp01(fg(mv)) * 255);
    lut[i * 4 + 2] = Math.round(clamp01(fb(mv)) * 255);
    lut[i * 4 + 3] = 255;
  }
  return lut;
}

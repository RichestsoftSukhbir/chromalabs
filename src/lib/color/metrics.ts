// Color measurement used for practice scoring. Pure functions over RGBA byte arrays.

export type Lab = [number, number, number];

const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const LIN = Array.from({ length: 256 }, (_, i) => lin(i));

/** sRGB bytes → CIELAB (D65). */
export function srgbToLab(r: number, g: number, b: number): Lab {
  const R = LIN[r | 0], G = LIN[g | 0], B = LIN[b | 0];
  const x = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const y = 0.2126729 * R + 0.7151522 * G + 0.072175 * B;
  const z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** CIEDE2000 color difference (Sharma, Wu & Dalal 2005). */
export function deltaE2000([L1, a1, b1]: Lab, [L2, a2, b2]: Lab): number {
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cb = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h = (b: number, a: number) => { if (a === 0 && b === 0) return 0; const v = Math.atan2(b, a) / rad; return v < 0 ? v + 360 : v; };
  const h1p = h(b1, a1p), h2p = h(b2, a2p);
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) { dhp = h2p - h1p; if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360; }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);
  const Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p;
  if (C1p * C2p !== 0) { if (Math.abs(h1p - h2p) > 180) hbp += h1p + h2p < 360 ? 360 : -360; hbp /= 2; }
  const T = 1 - 0.17 * Math.cos((hbp - 30) * rad) + 0.24 * Math.cos(2 * hbp * rad) + 0.32 * Math.cos((3 * hbp + 6) * rad) - 0.2 * Math.cos((4 * hbp - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hbp - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbp, Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}

export type CompareResult = { mean: number; p95: number; max: number };

/** Per-pixel ΔE2000 between two same-sized RGBA images, sampled with a stride for speed. */
export function compareImages(a: Uint8Array | Uint8ClampedArray, b: Uint8Array | Uint8ClampedArray, stride = 1): CompareResult {
  if (a.length !== b.length) throw new Error('Images differ in size');
  const ds: number[] = [];
  for (let i = 0; i < a.length; i += 4 * stride) {
    ds.push(deltaE2000(srgbToLab(a[i], a[i + 1], a[i + 2]), srgbToLab(b[i], b[i + 1], b[i + 2])));
  }
  ds.sort((x, y) => x - y);
  const mean = ds.reduce((s, v) => s + v, 0) / Math.max(1, ds.length);
  return { mean, p95: ds[Math.floor(ds.length * 0.95)] ?? 0, max: ds[ds.length - 1] ?? 0 };
}

/** clipHi counts any channel at its maximum (color clipping); clipWhite only pixels that are pure white. */
export type ImageStats = { meanL: number; clipLo: number; clipHi: number; clipWhite: number; p5L: number; p95L: number };

export function imageStats(px: Uint8Array | Uint8ClampedArray): ImageStats {
  const hist = new Uint32Array(101);
  let clipLo = 0, clipHi = 0, clipWhite = 0, sum = 0, n = 0;
  for (let i = 0; i < px.length; i += 4) {
    const L = srgbToLab(px[i], px[i + 1], px[i + 2])[0];
    hist[Math.max(0, Math.min(100, Math.round(L)))]++;
    sum += L; n++;
    if (px[i] <= 2 && px[i + 1] <= 2 && px[i + 2] <= 2) clipLo++;
    if (px[i] >= 253 || px[i + 1] >= 253 || px[i + 2] >= 253) clipHi++;
    if (px[i] >= 250 && px[i + 1] >= 250 && px[i + 2] >= 250) clipWhite++;
  }
  const pct = (p: number) => { let acc = 0; for (let i = 0; i <= 100; i++) { acc += hist[i]; if (acc >= n * p) return i; } return 100; };
  return { meanL: sum / Math.max(1, n), clipLo: clipLo / Math.max(1, n), clipHi: clipHi / Math.max(1, n), clipWhite: clipWhite / Math.max(1, n), p5L: pct(0.05), p95L: pct(0.95) };
}

/** Average Lab inside a small square around a normalised point. */
export function sampleLab(px: Uint8Array | Uint8ClampedArray, w: number, h: number, x: number, y: number, radius = 2): Lab {
  const cx = Math.round(x * (w - 1)), cy = Math.round(y * (h - 1));
  let r = 0, g = 0, b = 0, n = 0;
  for (let yy = cy - radius; yy <= cy + radius; yy++) for (let xx = cx - radius; xx <= cx + radius; xx++) {
    if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
    const i = (yy * w + xx) * 4;
    r += px[i]; g += px[i + 1]; b += px[i + 2]; n++;
  }
  return srgbToLab(r / n, g / n, b / n);
}

/** Chroma of a Lab color: distance from neutral grey. */
export const chroma = ([, a, b]: Lab) => Math.hypot(a, b);

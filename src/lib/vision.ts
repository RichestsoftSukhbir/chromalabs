// Classical computer vision used by the "smart" tools. No models, no network:
// every result comes from colour statistics, edges and patch search, so it is
// deterministic and runs on the device.

export type Img = { data: Uint8ClampedArray; width: number; height: number };
/** A soft mask, one float 0..1 per pixel. */
export type SoftMask = { data: Float32Array; width: number; height: number };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

// ---------------------------------------------------------------------------
// resampling

/** Area-average downscale so the long edge is at most `edge`. Returns the input when already small. */
export function shrink(img: Img, edge: number): Img {
  const k = Math.min(1, edge / Math.max(img.width, img.height));
  if (k >= 1) return img;
  const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const out = new Uint8ClampedArray(w * h * 4);
  const sx = img.width / w, sy = img.height / h;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const i = (yy * img.width + xx) * 4;
        r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; a += img.data[i + 3]; n++;
      }
      const o = (y * w + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n;
    }
  }
  return { data: out, width: w, height: h };
}

/** Bilinear resize of a float mask. */
export function resizeMask(m: SoftMask, w: number, h: number): SoftMask {
  if (m.width === w && m.height === h) return m;
  const out = new Float32Array(w * h);
  const sx = m.width / w, sy = m.height / h;
  for (let y = 0; y < h; y++) {
    const fy = Math.min(m.height - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy), y1 = Math.min(m.height - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(m.width - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx), x1 = Math.min(m.width - 1, x0 + 1), tx = fx - x0;
      const a = m.data[y0 * m.width + x0] * (1 - tx) + m.data[y0 * m.width + x1] * tx;
      const b = m.data[y1 * m.width + x0] * (1 - tx) + m.data[y1 * m.width + x1] * tx;
      out[y * w + x] = a * (1 - ty) + b * ty;
    }
  }
  return { data: out, width: w, height: h };
}

// ---------------------------------------------------------------------------
// filters on float planes

/** Box blur with clamped edges, O(n) per pass. */
export function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r < 1) return src.slice();
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[row + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc / n;
      acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / n;
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/** Edge-preserving guided filter (He et al.) with a grey guide. */
export function guidedFilter(guide: Float32Array, p: Float32Array, w: number, h: number, r: number, eps: number): Float32Array {
  const n = w * h;
  const ip = new Float32Array(n), ii = new Float32Array(n);
  for (let i = 0; i < n; i++) { ip[i] = guide[i] * p[i]; ii[i] = guide[i] * guide[i]; }
  const mI = boxBlur(guide, w, h, r), mP = boxBlur(p, w, h, r), mIP = boxBlur(ip, w, h, r), mII = boxBlur(ii, w, h, r);
  const a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const cov = mIP[i] - mI[i] * mP[i], v = mII[i] - mI[i] * mI[i];
    a[i] = cov / (v + eps);
    b[i] = mP[i] - a[i] * mI[i];
  }
  const ma = boxBlur(a, w, h, r), mb = boxBlur(b, w, h, r);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = ma[i] * guide[i] + mb[i];
  return out;
}

export function luminance(img: Img): Float32Array {
  const n = img.width * img.height, out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (0.2126 * img.data[i * 4] + 0.7152 * img.data[i * 4 + 1] + 0.0722 * img.data[i * 4 + 2]) / 255;
  return out;
}

// ---------------------------------------------------------------------------
// colour

const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const R = LIN[r], G = LIN[g], B = LIN[b];
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function labToRgb(L: number, A: number, Bv: number): [number, number, number] {
  const fy = (L + 16) / 116, fx = fy + A / 500, fz = fy - Bv / 200;
  const inv = (t: number) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883;
  const lr = 3.2406 * X - 1.5372 * Y - 0.4986 * Z;
  const lg = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
  const lb = 0.0557 * X - 0.204 * Y + 1.057 * Z;
  const g = (c: number) => 255 * clamp01(c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  return [g(lr), g(lg), g(lb)];
}

function labPlanes(img: Img) {
  const n = img.width * img.height;
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [l, a, b] = rgbToLab(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]);
    L[i] = l; A[i] = a; B[i] = b;
  }
  return { L, A, B };
}

export type LabStats = { mean: [number, number, number]; std: [number, number, number]; count: number };

/** Mean and spread of a photo in Lab, optionally weighted by a mask. */
export function labStats(img: Img, weight?: Float32Array): LabStats {
  const n = img.width * img.height;
  const s = [0, 0, 0], q = [0, 0, 0];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const wgt = (weight ? weight[i] : 1) * (img.data[i * 4 + 3] / 255);
    if (wgt <= 0.01) continue;
    const lab = rgbToLab(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]);
    for (let c = 0; c < 3; c++) { s[c] += lab[c] * wgt; q[c] += lab[c] * lab[c] * wgt; }
    total += wgt;
  }
  if (!total) return { mean: [50, 0, 0], std: [1, 1, 1], count: 0 };
  const mean = s.map((v) => v / total) as [number, number, number];
  const std = q.map((v, c) => Math.sqrt(Math.max(1e-4, v / total - mean[c] * mean[c]))) as [number, number, number];
  return { mean, std, count: total };
}

/**
 * Reinhard colour transfer: moves the target's Lab mean and spread toward the reference.
 * `luminance` scales how much the light (L) channel is matched, `amount` the colour channels.
 */
export function transferColor(img: Img, from: LabStats, to: LabStats, opts: { amount?: number; luminance?: number; mask?: Float32Array } = {}): Uint8ClampedArray {
  const amount = opts.amount ?? 1, lum = opts.luminance ?? amount;
  const out = new Uint8ClampedArray(img.data);
  const n = img.width * img.height;
  const k = [0, 1, 2].map((c) => Math.min(2.5, Math.max(0.4, to.std[c] / from.std[c])));
  for (let i = 0; i < n; i++) {
    const m = opts.mask ? opts.mask[i] : 1;
    if (m <= 0.002) continue;
    const lab = rgbToLab(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]);
    const t = [0, 1, 2].map((c) => (lab[c] - from.mean[c]) * k[c] + to.mean[c]);
    const L = lab[0] + (t[0] - lab[0]) * lum * m;
    const A = lab[1] + (t[1] - lab[1]) * amount * m;
    const B = lab[2] + (t[2] - lab[2]) * amount * m;
    const [r, g, b] = labToRgb(L, A, B);
    out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b;
  }
  return out;
}

// ---------------------------------------------------------------------------
// segmentation helpers

export function otsu(values: Float32Array, weight?: (i: number) => boolean): number {
  const hist = new Float64Array(256);
  let n = 0;
  for (let i = 0; i < values.length; i++) {
    if (weight && !weight(i)) continue;
    hist[Math.min(255, Math.max(0, Math.round(values[i] * 255)))]++; n++;
  }
  if (!n) return 0.5;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, at = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = n - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; at = t; }
  }
  return at / 255;
}

/** 4-connected component labels for pixels where on[i] is true. Returns labels (0 = off) and sizes. */
export function components(on: Uint8Array, w: number, h: number) {
  const labels = new Int32Array(w * h);
  const sizes: number[] = [0];
  const stack = new Int32Array(w * h);
  let next = 1;
  for (let s = 0; s < w * h; s++) {
    if (!on[s] || labels[s]) continue;
    let top = 0, size = 0;
    stack[top++] = s; labels[s] = next;
    while (top) {
      const p = stack[--top]; size++;
      const x = p % w, y = (p - x) / w;
      if (x > 0 && on[p - 1] && !labels[p - 1]) { labels[p - 1] = next; stack[top++] = p - 1; }
      if (x < w - 1 && on[p + 1] && !labels[p + 1]) { labels[p + 1] = next; stack[top++] = p + 1; }
      if (y > 0 && on[p - w] && !labels[p - w]) { labels[p - w] = next; stack[top++] = p - w; }
      if (y < h - 1 && on[p + w] && !labels[p + w]) { labels[p + w] = next; stack[top++] = p + w; }
    }
    sizes.push(size); next++;
  }
  return { labels, sizes };
}

/** Fills holes: background regions that do not touch the frame edge become foreground. */
export function fillHoles(on: Uint8Array, w: number, h: number): Uint8Array {
  const off = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) off[i] = on[i] ? 0 : 1;
  const { labels } = components(off, w, h);
  const edge = new Set<number>();
  for (let x = 0; x < w; x++) { edge.add(labels[x]); edge.add(labels[(h - 1) * w + x]); }
  for (let y = 0; y < h; y++) { edge.add(labels[y * w]); edge.add(labels[y * w + w - 1]); }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = on[i] || !edge.has(labels[i]) ? 1 : 0;
  return out;
}

/** Colour histogram classifier: 16 levels per channel, Laplace smoothed. */
function colourModel(img: Img, pick: (i: number) => number) {
  const bins = new Float32Array(4096);
  let total = 0;
  for (let i = 0; i < img.width * img.height; i++) {
    const wgt = pick(i);
    if (!wgt) continue;
    bins[((img.data[i * 4] >> 4) << 8) | ((img.data[i * 4 + 1] >> 4) << 4) | (img.data[i * 4 + 2] >> 4)] += wgt;
    total += wgt;
  }
  // spread each bin a little so near colours share evidence
  const smooth = new Float32Array(4096);
  for (let r = 0; r < 16; r++) for (let g = 0; g < 16; g++) for (let b = 0; b < 16; b++) {
    let acc = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dg = -1; dg <= 1; dg++) for (let db = -1; db <= 1; db++) {
      const R = r + dr, G = g + dg, B = b + db;
      if (R < 0 || G < 0 || B < 0 || R > 15 || G > 15 || B > 15) continue;
      acc += bins[(R << 8) | (G << 4) | B] * (dr || dg || db ? 0.35 : 1);
    }
    smooth[(r << 8) | (g << 4) | b] = acc;
  }
  return (i: number) => (smooth[((img.data[i * 4] >> 4) << 8) | ((img.data[i * 4 + 1] >> 4) << 4) | (img.data[i * 4 + 2] >> 4)] + 0.5) / (total + 2048);
}

function kmeans(points: number[][], k: number, iterations = 10): number[][] {
  if (!points.length) return [];
  const centres = Array.from({ length: Math.min(k, points.length) }, (_, i) => points[Math.floor((i + 0.5) * points.length / Math.min(k, points.length))].slice());
  const assign = new Int32Array(points.length);
  for (let it = 0; it < iterations; it++) {
    points.forEach((p, i) => {
      let best = 0, bd = Infinity;
      centres.forEach((c, j) => { const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (d < bd) { bd = d; best = j; } });
      assign[i] = best;
    });
    const sums = centres.map(() => [0, 0, 0, 0]);
    points.forEach((p, i) => { const s = sums[assign[i]]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; });
    sums.forEach((s, j) => { if (s[3]) centres[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  return centres;
}

/** Turns a rough binary mask into a soft matte that follows image edges. */
function refineEdges(img: Img, rough: SoftMask, outW: number, outH: number, radiusFraction = 0.006, edge = 1024): SoftMask {
  const work = shrink(img, edge);
  const up = resizeMask(rough, work.width, work.height);
  const r = Math.max(2, Math.round(Math.max(work.width, work.height) * radiusFraction));
  const soft = guidedFilter(luminance(work), up.data, work.width, work.height, r, 1e-3);
  for (let i = 0; i < soft.length; i++) {
    const t = clamp01((soft[i] - 0.25) / 0.5);
    soft[i] = t * t * (3 - 2 * t);
  }
  return resizeMask({ data: soft, width: work.width, height: work.height }, outW, outH);
}

// ---------------------------------------------------------------------------
// select subject

type Gauss = { w: number; mean: number[]; inv: number[]; logNorm: number };
/** Gaussian mixture in RGB (0..1), full covariance, fitted from k-means clusters. */
function fitGmm(px: Float32Array, pick: Uint8Array, k = 5): Gauss[] {
  const idx: number[] = [];
  const n = pick.length;
  const step = Math.max(1, Math.floor(pick.reduce((a, v) => a + v, 0) / 6000));
  let c = 0;
  for (let i = 0; i < n; i++) if (pick[i] && c++ % step === 0) idx.push(i);
  if (idx.length < k * 4) return [];
  const pts = idx.map((i) => [px[i * 3], px[i * 3 + 1], px[i * 3 + 2]]);
  const centres = kmeans(pts, k, 8);
  const groups: number[][][] = centres.map(() => []);
  for (const p of pts) {
    let best = 0, bd = Infinity;
    centres.forEach((m, j) => { const d = (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2 + (p[2] - m[2]) ** 2; if (d < bd) { bd = d; best = j; } });
    groups[best].push(p);
  }
  const out: Gauss[] = [];
  for (const g of groups) {
    if (g.length < 6) continue;
    const mean = [0, 1, 2].map((d) => g.reduce((a, p) => a + p[d], 0) / g.length);
    const cov = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (const p of g) for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) cov[r * 3 + q] += (p[r] - mean[r]) * (p[q] - mean[q]);
    for (let i = 0; i < 9; i++) cov[i] = cov[i] / g.length + (i % 4 === 0 ? 4e-4 : 0);
    const [a, b2, c2, d, e, f, gg, h, i2] = cov;
    const det = a * (e * i2 - f * h) - b2 * (d * i2 - f * gg) + c2 * (d * h - e * gg);
    if (!(det > 0)) continue;
    const inv = [(e * i2 - f * h) / det, (c2 * h - b2 * i2) / det, (b2 * f - c2 * e) / det, (f * gg - d * i2) / det, (a * i2 - c2 * gg) / det, (c2 * d - a * f) / det, (d * h - e * gg) / det, (b2 * gg - a * h) / det, (a * e - b2 * d) / det];
    out.push({ w: g.length / pts.length, mean, inv, logNorm: -0.5 * Math.log(det) - 2.7568 });
  }
  return out;
}
function gmmLogLik(m: Gauss[], r: number, g: number, b: number) {
  let s = 0;
  for (const k of m) {
    const x = r - k.mean[0], y = g - k.mean[1], z = b - k.mean[2], v = k.inv;
    const q = x * (v[0] * x + v[1] * y + v[2] * z) + y * (v[3] * x + v[4] * y + v[5] * z) + z * (v[6] * x + v[7] * y + v[8] * z);
    s += k.w * Math.exp(k.logNorm - 0.5 * Math.min(q, 60));
  }
  return Math.log(s + 1e-12);
}

export type SubjectOptions = {
  /** 'high' works at a larger size with more refinement passes */
  quality?: 'basic' | 'high';
  /** object selection: only look inside this rectangle (image pixels) */
  hint?: { x: number; y: number; w: number; h: number };
};

/**
 * Finds the main subject with a GrabCut-style loop: colour mixtures for subject and
 * background, refined by edge-aware mean-field smoothing. Seeds come from how unlike
 * the frame border each colour is, weighted toward the centre. Transparent pixels are
 * always background, so placed layers work.
 */
export function selectSubject(img: Img, opts: SubjectOptions = {}): SoftMask {
  const high = opts.quality === 'high';
  const empty = () => ({ data: new Float32Array(img.width * img.height), width: img.width, height: img.height });
  // crop to the hint or to the opaque content, so borders mean something
  let x0 = img.width, y0 = img.height, x1 = -1, y1 = -1;
  if (opts.hint) {
    x0 = Math.max(0, Math.floor(opts.hint.x)); y0 = Math.max(0, Math.floor(opts.hint.y));
    x1 = Math.min(img.width - 1, Math.ceil(opts.hint.x + opts.hint.w)); y1 = Math.min(img.height - 1, Math.ceil(opts.hint.y + opts.hint.h));
  } else {
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3] > 127) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  if (x1 - x0 < 8 || y1 - y0 < 8) return empty();
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const crop = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) crop.set(img.data.subarray(((y + y0) * img.width + x0) * 4, ((y + y0) * img.width + x0 + cw) * 4), y * cw * 4);
  const cropImg: Img = { data: crop, width: cw, height: ch };

  const small = shrink(cropImg, high ? 480 : 320);
  const { width: w, height: h } = small;
  const n = w * h;
  const opaque = new Uint8Array(n);
  for (let i = 0; i < n; i++) opaque[i] = small.data[i * 4 + 3] > 127 ? 1 : 0;
  const rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) rgb[i * 3 + c] = small.data[i * 4 + c] / 255;
  const { L, A, B } = labPlanes(small);
  const Lb = boxBlur(L, w, h, 1), Ab = boxBlur(A, w, h, 1), Bb = boxBlur(B, w, h, 1);

  // background prior: colours along the frame border (or the opaque edge)
  const margin = Math.max(2, Math.round(Math.min(w, h) * 0.035));
  const isBorder = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!opaque[i]) continue;
    let edge = x < margin || y < margin || x >= w - margin || y >= h - margin;
    if (!edge) for (const q of [i - margin, i + margin, i - margin * w, i + margin * w]) if (!opaque[q]) { edge = true; break; }
    isBorder[i] = edge ? 1 : 0;
  }
  // portraits: the bottom edge usually cuts through the subject, so it counts less
  const border: number[][] = [];
  for (let i = 0; i < n; i++) if (isBorder[i] && (Math.floor(i / w) < h - margin || i % 3 === 0)) border.push([Lb[i], Ab[i], Bb[i]]);
  const centres = kmeans(border, 10);
  let mL = 0, mA = 0, mB = 0, cnt = 0;
  for (let i = 0; i < n; i++) if (opaque[i]) { mL += Lb[i]; mA += Ab[i]; mB += Bb[i]; cnt++; }
  mL /= cnt || 1; mA /= cnt || 1; mB /= cnt || 1;
  const sal = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!opaque[i]) continue;
    let d = Infinity;
    for (const c of centres) d = Math.min(d, (Lb[i] - c[0]) ** 2 * 0.6 + (Ab[i] - c[1]) ** 2 + (Bb[i] - c[2]) ** 2);
    const ft = Math.sqrt((Lb[i] - mL) ** 2 + (Ab[i] - mA) ** 2 + (Bb[i] - mB) ** 2);
    const dx = (x / w - 0.5) / 0.34, dy = (y / h - 0.55) / 0.42;
    const centre = Math.exp(-0.5 * (dx * dx + dy * dy));
    sal[i] = (0.75 * Math.sqrt(d) + 0.25 * ft) * (opts.hint ? 0.5 + 0.5 * centre : 0.15 + 0.85 * centre);
  }
  const top = Float32Array.from(sal).sort()[Math.floor(n * 0.97)] || 1;
  for (let i = 0; i < n; i++) sal[i] = clamp01(sal[i] / top);
  const salS = boxBlur(sal, w, h, 2);
  const t = Math.max(0.15, otsu(salS, (i) => opaque[i] === 1));

  // trimap seeds
  let fg = new Uint8Array(n);
  for (let i = 0; i < n; i++) fg[i] = opaque[i] && salS[i] > t ? 1 : 0;
  const sureBg = (i: number) => !opaque[i] || (isBorder[i] && Math.floor(i / w) < h - margin && salS[i] < t * 1.4);
  const guide = luminance(small);
  const Q = new Float32Array(n);
  for (let i = 0; i < n; i++) Q[i] = fg[i];

  const rounds = high ? 5 : 3;
  for (let round = 0; round < rounds; round++) {
    const fgPick = new Uint8Array(n), bgPick = new Uint8Array(n);
    for (let i = 0; i < n; i++) { if (sureBg(i)) bgPick[i] = 1; else if (Q[i] > 0.5) fgPick[i] = 1; else bgPick[i] = 1; }
    const F = fitGmm(rgb, fgPick), Bg = fitGmm(rgb, bgPick, 6);
    if (!F.length || !Bg.length) break;
    const unary = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (sureBg(i)) { unary[i] = -12; continue; }
      const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
      const lf = gmmLogLik(F, r, g, b), lb = gmmLogLik(Bg, r, g, b);
      // the saliency prior nudges ambiguous colours
      unary[i] = Math.max(-12, Math.min(12, lf - lb)) + (salS[i] - t) * 3;
    }
    // mean-field: neighbours that are alike in brightness agree
    for (let it = 0; it < (high ? 6 : 4); it++) {
      const m = guidedFilter(guide, Q, w, h, high ? 3 : 2, 4e-3);
      for (let i = 0; i < n; i++) Q[i] = 1 / (1 + Math.exp(-(unary[i] + 5 * (2 * m[i] - 1))));
    }
  }
  for (let i = 0; i < n; i++) fg[i] = Q[i] > 0.5 ? 1 : 0;

  // keep blobs that matter: big ones, or ones holding the strongest saliency
  const { labels, sizes } = components(fg, w, h);
  const largest = Math.max(0, ...sizes);
  if (largest < n * 0.003) return empty();
  const salOf = new Float32Array(sizes.length);
  for (let i = 0; i < n; i++) if (labels[i]) salOf[labels[i]] += salS[i];
  const bestSal = Math.max(...salOf);
  const keep = sizes.map((s, k) => salOf[k] >= bestSal * 0.35 || (s >= largest * 0.5 && salOf[k] >= bestSal * 0.15));
  for (let i = 0; i < n; i++) fg[i] = fg[i] && keep[labels[i]] ? 1 : 0;
  fg = fillHoles(fg, w, h) as Uint8Array<ArrayBuffer>;
  const rough = new Float32Array(n);
  for (let i = 0; i < n; i++) rough[i] = fg[i] ? Math.max(0.5, Q[i]) : Math.min(0.5, Q[i]) * 0.5;

  // edges at a higher resolution, guided by the photo
  const refined = refineEdges(cropImg, { data: rough, width: w, height: h }, cw, ch, high ? 0.004 : 0.006, high ? 1600 : 1024);
  const out = new Float32Array(img.width * img.height);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const i = (y + y0) * img.width + x + x0;
    out[i] = img.data[i * 4 + 3] > 127 ? refined.data[y * cw + x] : 0;
  }
  return { data: out, width: img.width, height: img.height };
}

// ---------------------------------------------------------------------------
// select sky

/**
 * Sky: smooth, fairly bright regions grown from the top edge, then extended to
 * matching sky colour seen through gaps (branches, wires) above the horizon.
 */
export function selectSky(img: Img): SoftMask {
  const small = shrink(img, 320);
  const { width: w, height: h } = small;
  const n = w * h;
  const lum = boxBlur(luminance(small), w, h, 1);
  const { L, A, B } = labPlanes(small);
  const grad = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const gx = lum[i + 1 - w] + 2 * lum[i + 1] + lum[i + 1 + w] - lum[i - 1 - w] - 2 * lum[i - 1] - lum[i - 1 + w];
    const gy = lum[i - 1 + w] + 2 * lum[i + w] + lum[i + 1 + w] - lum[i - 1 - w] - 2 * lum[i - w] - lum[i + 1 - w];
    grad[i] = Math.hypot(gx, gy);
  }
  const texture = boxBlur(grad, w, h, 2);
  const sortedLum = Float32Array.from(lum).sort();
  const brightFloor = Math.max(0.12, Math.min(0.42, sortedLum[Math.floor(n * 0.35)]));
  const candidate = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const blueish = B[i] < 12 || (A[i] > 4 && L[i] > 45); // blue or sunset tones
    candidate[i] = texture[i] < 0.09 && lum[i] > brightFloor && (blueish || L[i] > 70) ? 1 : 0;
  }
  // grow from the top row through small colour steps
  const sky = new Uint8Array(n);
  const stack: number[] = [];
  for (let x = 0; x < w; x++) if (candidate[x]) { sky[x] = 1; stack.push(x); }
  if (!stack.length) return { data: new Float32Array(img.width * img.height), width: img.width, height: img.height };
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w, y = (p - x) / w;
    const visit = (q: number) => {
      if (sky[q] || !candidate[q]) return;
      if ((L[q] - L[p]) ** 2 + (A[q] - A[p]) ** 2 + (B[q] - B[p]) ** 2 > 36) return;
      sky[q] = 1; stack.push(q);
    };
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (y > 0) visit(p - w);
    if (y < h - 1) visit(p + w);
  }
  let count = 0, lowest = 0;
  for (let i = 0; i < n; i++) if (sky[i]) { count++; lowest = Math.max(lowest, Math.floor(i / w)); }
  if (count < n * 0.01) return { data: new Float32Array(img.width * img.height), width: img.width, height: img.height };

  // clouds and blue gaps between them: anything sky-like above the ground line of its column.
  // The ground starts where a run of sky-unlike pixels appears, scanning down (cloud edges are shorter).
  const skyLike = (q: number) => candidate[q] === 1
    || (L[q] > 50 && Math.hypot(A[q], B[q]) < 28 && A[q] > -8 && texture[q] < 0.5 && lum[q] > brightFloor)
    // smooth grey cloud shadow
    || (L[q] > 42 && Math.hypot(A[q], B[q]) < 20 && A[q] > -6 && texture[q] < 0.15)
    // bright cloud edges are busy but still sky
    || (L[q] > 78 && Math.hypot(A[q], B[q]) < 20 && texture[q] < 0.9);
  const groundRun = Math.max(8, Math.round(h * 0.06));
  const ground = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    let run = 0, at = h;
    for (let y = 0; y < h; y++) {
      if (skyLike(y * w + x)) run = 0; else if (++run >= groundRun) { at = y - groundRun + 1; break; }
    }
    ground[x] = at;
  }
  const grow: number[] = [];
  for (let i = 0; i < n; i++) if (sky[i]) grow.push(i);
  while (grow.length) {
    const p = grow.pop()!;
    const x = p % w, y = (p - x) / w;
    for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
      if (q < 0 || sky[q] || !skyLike(q) || Math.floor(q / w) >= ground[q % w]) continue;
      sky[q] = 1; grow.push(q);
    }
  }
  // shaded cloud islands: non-sky pockets that do not connect down to the ground become sky
  const earth = new Uint8Array(n);
  const stack2: number[] = [];
  for (let i = 0; i < n; i++) if (!sky[i] && Math.floor(i / w) >= ground[i % w]) { earth[i] = 1; stack2.push(i); }
  while (stack2.length) {
    const p = stack2.pop()!;
    const x = p % w, y = (p - x) / w;
    for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
      if (q < 0 || earth[q] || sky[q]) continue;
      earth[q] = 1; stack2.push(q);
    }
  }
  for (let i = 0; i < n; i++) if (!sky[i] && !earth[i]) sky[i] = 1;
  lowest = 0;
  for (let i = 0; i < n; i++) if (sky[i]) lowest = Math.max(lowest, Math.floor(i / w));

  // gaps between branches: sky-coloured pixels above the horizon line
  const ps = colourModel(small, (i) => sky[i]);
  const pn = colourModel(small, (i) => (sky[i] ? 0 : 1));
  for (let i = 0; i < n; i++) {
    if (sky[i] || Math.floor(i / w) > lowest) continue;
    const a = ps(i), b = pn(i);
    if (a / (a + b) > 0.7 && lum[i] > brightFloor) sky[i] = 1;
  }
  const rough = new Float32Array(n);
  for (let i = 0; i < n; i++) rough[i] = sky[i];
  return refineEdges(img, { data: rough, width: w, height: h }, img.width, img.height, 0.004);
}

// ---------------------------------------------------------------------------
// other masks

/** In-focus areas: local detail energy, thresholded and closed. */
export function selectFocus(img: Img): SoftMask {
  const small = shrink(img, 400);
  const { width: w, height: h } = small;
  const lum = luminance(small);
  const lap = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    lap[i] = Math.abs(4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - w] - lum[i + w]);
  }
  const energy = boxBlur(boxBlur(lap, w, h, 3), w, h, 3);
  const top = Float32Array.from(energy).sort()[Math.floor(energy.length * 0.98)] || 1;
  for (let i = 0; i < energy.length; i++) energy[i] = clamp01(energy[i] / top);
  const t = otsu(energy);
  let on: Uint8Array = new Uint8Array(w * h);
  for (let i = 0; i < on.length; i++) on[i] = energy[i] > t ? 1 : 0;
  on = fillHoles(on, w, h);
  const rough = new Float32Array(w * h);
  for (let i = 0; i < rough.length; i++) rough[i] = on[i];
  return refineEdges(img, { data: boxBlur(rough, w, h, 2), width: w, height: h }, img.width, img.height);
}

/** Skin-tone likelihood from the YCbCr skin cluster, softened. */
export function selectSkin(img: Img): SoftMask {
  const n = img.width * img.height;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = img.data[i * 4], g = img.data[i * 4 + 1], b = img.data[i * 4 + 2];
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    const dcb = (cb - 104) / 20, dcr = (cr - 152) / 18;
    out[i] = y > 40 ? Math.exp(-0.5 * (dcb * dcb + dcr * dcr) * 1.6) : 0;
  }
  return { data: boxBlur(out, img.width, img.height, Math.max(1, Math.round(Math.max(img.width, img.height) / 400))), width: img.width, height: img.height };
}

/** Pixels similar to a sampled colour. `fuzziness` is a Lab distance. */
export function colorRange(img: Img, sample: [number, number, number], fuzziness: number): SoftMask {
  const n = img.width * img.height;
  const out = new Float32Array(n);
  const [sl, sa, sb] = rgbToLab(sample[0], sample[1], sample[2]);
  for (let i = 0; i < n; i++) {
    const [l, a, b] = rgbToLab(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]);
    const d = Math.sqrt((l - sl) ** 2 * 0.5 + (a - sa) ** 2 + (b - sb) ** 2);
    out[i] = clamp01(1 - d / Math.max(1, fuzziness));
  }
  return { data: out, width: img.width, height: img.height };
}

// ---------------------------------------------------------------------------
// content-aware fill (multi-scale PatchMatch)

type Level = { w: number; h: number; px: Float32Array; hole: Uint8Array };

function halve(l: Level): Level {
  const w = Math.max(1, l.w >> 1), h = Math.max(1, l.h >> 1);
  const px = new Float32Array(w * h * 3), hole = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, n = 0, any = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const sx = Math.min(l.w - 1, x * 2 + dx), sy = Math.min(l.h - 1, y * 2 + dy), i = sy * l.w + sx;
      if (l.hole[i]) { any = 1; continue; }
      r += l.px[i * 3]; g += l.px[i * 3 + 1]; b += l.px[i * 3 + 2]; n++;
    }
    const o = y * w + x;
    hole[o] = any;
    if (n) { px[o * 3] = r / n; px[o * 3 + 1] = g / n; px[o * 3 + 2] = b / n; }
  }
  return { w, h, px, hole };
}

/** Diffuses known colours into the hole, ring by ring, as a starting guess. */
function diffuseFill(l: Level) {
  const known = new Uint8Array(l.w * l.h);
  for (let i = 0; i < known.length; i++) known[i] = l.hole[i] ? 0 : 1;
  let remaining = known.length - known.reduce((a, v) => a + v, 0);
  let guard = 0;
  while (remaining > 0 && guard++ < 4096) {
    const add: number[] = [];
    for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) {
      const i = y * l.w + x;
      if (known[i]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= l.w || yy >= l.h) continue;
        const j = yy * l.w + xx;
        if (!known[j]) continue;
        r += l.px[j * 3]; g += l.px[j * 3 + 1]; b += l.px[j * 3 + 2]; n++;
      }
      if (n) { l.px[i * 3] = r / n; l.px[i * 3 + 1] = g / n; l.px[i * 3 + 2] = b / n; add.push(i); }
    }
    if (!add.length) break;
    for (const i of add) known[i] = 1;
    remaining -= add.length;
  }
}

function patchMatchLevel(l: Level, iterations: number, R: number, init: Int32Array | null, seed: { v: number }): Int32Array {
  const { w, h, px, hole } = l;
  const rand = () => { seed.v = (seed.v * 1664525 + 1013904223) >>> 0; return seed.v / 4294967296; };
  // a source centre must have its whole patch inside the frame and outside the hole
  const holeD = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!hole[y * w + x]) continue;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h) holeD[yy * w + xx] = 1;
    }
  }
  const valid = new Uint8Array(w * h);
  const validList: number[] = [];
  for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) if (!holeD[y * w + x]) { valid[y * w + x] = 1; validList.push(y * w + x); }
  if (!validList.length) {
    // too small to search: keep the diffusion guess
    return init ?? new Int32Array(0);
  }
  const targets: number[] = [];
  for (let i = 0; i < w * h; i++) if (holeD[i]) targets.push(i);
  const nnf = new Int32Array(w * h).fill(-1);
  const cost = new Float32Array(w * h).fill(Infinity);

  const full = (2 * R + 1) * (2 * R + 1);
  const dist = (t: number, s: number, cut: number) => {
    const bound = cut * full;
    const tx = t % w, ty = (t - tx) / w, sx = s % w, sy = (s - sx) / w;
    let d = 0, n = 0;
    for (let dy = -R; dy <= R; dy++) {
      const yy = ty + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -R; dx <= R; dx++) {
        const xx = tx + dx;
        if (xx < 0 || xx >= w) continue;
        const a = (yy * w + xx) * 3, b = ((sy + dy) * w + sx + dx) * 3;
        const dr = px[a] - px[b], dg = px[a + 1] - px[b + 1], db = px[a + 2] - px[b + 2];
        d += dr * dr + dg * dg + db * db; n++;
        if (d > bound) return Infinity;
      }
    }
    return n ? d / n : Infinity;
  };
  const tryMatch = (t: number, s: number) => {
    if (s < 0 || s >= w * h || !valid[s]) return;
    const d = dist(t, s, cost[t]);
    if (d < cost[t]) { cost[t] = d; nnf[t] = s; }
  };

  for (const t of targets) {
    const fromInit = init && init[t] >= 0 && valid[init[t]] ? init[t] : validList[Math.floor(rand() * validList.length)];
    nnf[t] = fromInit; cost[t] = dist(t, fromInit, Infinity);
  }

  const maxR = Math.max(w, h);
  for (let it = 0; it < iterations; it++) {
    // EM: search, then vote
    for (let pass = 0; pass < 2; pass++) {
      const forward = pass % 2 === 0;
      const step = forward ? 1 : -1;
      for (let k = 0; k < targets.length; k++) {
        const t = targets[forward ? k : targets.length - 1 - k];
        const tx = t % w;
        // propagation from the previous neighbours
        if (tx - step >= 0 && tx - step < w) { const nb = nnf[t - step]; if (nb >= 0) tryMatch(t, nb + step); }
        const up = t - step * w;
        if (up >= 0 && up < w * h) { const nb = nnf[up]; if (nb >= 0) tryMatch(t, nb + step * w); }
        // random search around the current best
        const cur = nnf[t];
        const cx = cur % w, cy = (cur - cx) / w;
        for (let r = maxR; r >= 1; r >>= 1) {
          const sx = Math.round(cx + (rand() * 2 - 1) * r), sy = Math.round(cy + (rand() * 2 - 1) * r);
          if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
          tryMatch(t, sy * w + sx);
        }
      }
    }
    // vote: each hole pixel averages the matching pixels of every patch covering it
    const acc = new Float32Array(w * h * 4);
    let sigma = 0, sn = 0;
    for (const t of targets) if (Number.isFinite(cost[t])) { sigma += cost[t]; sn++; }
    sigma = Math.max(1, sn ? sigma / sn : 1);
    for (const t of targets) {
      const s = nnf[t];
      if (s < 0) continue;
      const wgt = Math.exp(-cost[t] / (2 * sigma)) + 1e-6;
      const tx = t % w, ty = (t - tx) / w, sx = s % w, sy = (s - sx) / w;
      for (let dy = -R; dy <= R; dy++) {
        const yy = ty + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -R; dx <= R; dx++) {
          const xx = tx + dx;
          if (xx < 0 || xx >= w) continue;
          const o = yy * w + xx;
          if (!hole[o]) continue;
          const b = ((sy + dy) * w + sx + dx) * 3;
          acc[o * 4] += px[b] * wgt; acc[o * 4 + 1] += px[b + 1] * wgt; acc[o * 4 + 2] += px[b + 2] * wgt; acc[o * 4 + 3] += wgt;
        }
      }
    }
    for (let i = 0; i < w * h; i++) {
      if (!hole[i] || !acc[i * 4 + 3]) continue;
      px[i * 3] = acc[i * 4] / acc[i * 4 + 3];
      px[i * 3 + 1] = acc[i * 4 + 1] / acc[i * 4 + 3];
      px[i * 3 + 2] = acc[i * 4 + 2] / acc[i * 4 + 3];
    }
    // refresh costs against the new guess
    for (const t of targets) if (nnf[t] >= 0) cost[t] = dist(t, nnf[t], Infinity);
  }
  return nnf;
}

/**
 * Fills `hole` (non-zero = remove) with texture found elsewhere in the photo.
 * Works on a window around the hole so large photos stay fast.
 */
export function contentAwareFill(img: Img, hole: Uint8Array, opts: { patch?: number; quality?: number } = {}): Uint8ClampedArray {
  const { width: W, height: H } = img;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (hole[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const out = new Uint8ClampedArray(img.data);
  if (x1 < 0) return out;
  const R = Math.max(2, (opts.patch ?? 7) >> 1);
  const span = Math.max(x1 - x0, y1 - y0) + 1;
  const pad = Math.max(32, Math.round(span * 1.4));
  const cx0 = Math.max(0, x0 - pad), cy0 = Math.max(0, y0 - pad), cx1 = Math.min(W - 1, x1 + pad), cy1 = Math.min(H - 1, y1 + pad);
  const cw = cx1 - cx0 + 1, ch = cy1 - cy0 + 1;
  const base: Level = { w: cw, h: ch, px: new Float32Array(cw * ch * 3), hole: new Uint8Array(cw * ch) };
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const s = ((y + cy0) * W + x + cx0), o = y * cw + x;
    base.px[o * 3] = img.data[s * 4]; base.px[o * 3 + 1] = img.data[s * 4 + 1]; base.px[o * 3 + 2] = img.data[s * 4 + 2];
    base.hole[o] = hole[s] ? 1 : 0;
  }
  const pyramid: Level[] = [base];
  while (pyramid.length < 8) {
    const top = pyramid[pyramid.length - 1];
    if (Math.min(top.w, top.h) < 4 * (2 * R + 1)) break;
    let holeSpan = 0;
    for (let y = 0; y < top.h; y++) { let row = 0; for (let x = 0; x < top.w; x++) if (top.hole[y * top.w + x]) row++; holeSpan = Math.max(holeSpan, row); }
    if (holeSpan <= 2 * R) break;
    pyramid.push(halve(top));
  }
  const seed = { v: 12345 };
  const quality = Math.max(1, Math.min(3, opts.quality ?? 2));
  let nnf: Int32Array | null = null;
  for (let li = pyramid.length - 1; li >= 0; li--) {
    const l = pyramid[li];
    if (li === pyramid.length - 1) diffuseFill(l);
    else {
      const prev = pyramid[li + 1];
      // upsample the previous estimate into this level's hole
      for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) {
        const i = y * l.w + x;
        if (!l.hole[i]) continue;
        const px = Math.min(prev.w - 1, x >> 1), py = Math.min(prev.h - 1, y >> 1), j = py * prev.w + px;
        l.px[i * 3] = prev.px[j * 3]; l.px[i * 3 + 1] = prev.px[j * 3 + 1]; l.px[i * 3 + 2] = prev.px[j * 3 + 2];
      }
      if (nnf && nnf.length) {
        const up = new Int32Array(l.w * l.h).fill(-1);
        for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) {
          const px = Math.min(prev.w - 1, x >> 1), py = Math.min(prev.h - 1, y >> 1);
          const s = nnf[py * prev.w + px];
          if (s < 0) continue;
          const sx = (s % prev.w) * 2 + (x & 1), sy = Math.floor(s / prev.w) * 2 + (y & 1);
          if (sx < l.w && sy < l.h) up[y * l.w + x] = sy * l.w + sx;
        }
        nnf = up;
      }
    }
    const iterations = li === 0 ? quality + 1 : li === pyramid.length - 1 ? 6 : 3 + quality;
    nnf = patchMatchLevel(l, iterations, R, nnf, seed);
  }
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const o = y * cw + x;
    if (!base.hole[o]) continue;
    const s = ((y + cy0) * W + x + cx0) * 4;
    out[s] = base.px[o * 3]; out[s + 1] = base.px[o * 3 + 1]; out[s + 2] = base.px[o * 3 + 2];
    if (!out[s + 3]) out[s + 3] = 255;
  }
  return out;
}

// ---------------------------------------------------------------------------
// tone helpers

/** Per-channel levels that clip a small fraction at each end (Photoshop's Auto Color idea). */
export function autoLevels(img: Img, opts: { perChannel: boolean; clip?: number }): [number, number][] {
  const clip = opts.clip ?? 0.001;
  const hists = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let count = 0;
  for (let i = 0; i < img.width * img.height; i++) {
    if (img.data[i * 4 + 3] < 128) continue;
    const r = img.data[i * 4], g = img.data[i * 4 + 1], b = img.data[i * 4 + 2];
    hists[0][r]++; hists[1][g]++; hists[2][b]++;
    hists[3][Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)]++;
    count++;
  }
  const range = (hist: Uint32Array): [number, number] => {
    let lo = 0, hi = 255, seen = 0;
    while (lo < 255 && seen + hist[lo] <= count * clip) seen += hist[lo++];
    seen = 0;
    while (hi > 0 && seen + hist[hi] <= count * clip) seen += hist[hi--];
    return hi - lo < 8 ? [0, 255] : [lo, hi];
  };
  if (opts.perChannel) return [range(hists[0]), range(hists[1]), range(hists[2])];
  const all = range(hists[3]);
  return [all, all, all];
}

/** Edge-preserving smoothing per channel, guided by the photo itself. */
export function smoothPreservingEdges(img: Img, radius: number, strength: number, mask?: Float32Array): Uint8ClampedArray {
  const { width: w, height: h } = img;
  const n = w * h;
  const out = new Uint8ClampedArray(img.data);
  const eps = (0.002 + strength * 0.02) ** 2 * 4;
  for (let c = 0; c < 3; c++) {
    const p = new Float32Array(n);
    for (let i = 0; i < n; i++) p[i] = img.data[i * 4 + c] / 255;
    const q = guidedFilter(p, p, w, h, Math.max(1, radius), eps);
    for (let i = 0; i < n; i++) {
      const m = mask ? mask[i] : 1;
      out[i * 4 + c] = Math.round((p[i] + (q[i] - p[i]) * m) * 255);
    }
  }
  return out;
}

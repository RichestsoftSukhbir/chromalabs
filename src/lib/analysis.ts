// Classic (non-AI) image analysis: auto tone, auto straighten, dust detection, sharpness,
// perceptual hashing and exposure fusion. Pure functions over RGBA pixel buffers.

export type Pixels = { data: Uint8ClampedArray | Uint8Array; width: number; height: number };

const luma = (d: Pixels['data'], i: number) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];

function grey(p: Pixels): Float32Array {
  const g = new Float32Array(p.width * p.height);
  for (let i = 0; i < g.length; i++) g[i] = luma(p.data, i * 4) / 255;
  return g;
}

/** Percentile of luminance (0..1) */
function percentiles(p: Pixels, qs: number[]): number[] {
  const hist = new Uint32Array(256);
  const n = p.width * p.height;
  for (let i = 0; i < n; i++) hist[Math.round(luma(p.data, i * 4))]++;
  return qs.map((q) => {
    let acc = 0;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * q) return v / 255; }
    return 1;
  });
}

/** Tone settings that put the image's midtones near middle grey and stretch its ends, Lightroom "Auto" style. */
export function autoTone(p: Pixels): { exposure: number; contrast: number; highlights: number; shadows: number; whites: number; blacks: number; vibrance: number } {
  const [p01, p50, p99] = percentiles(p, [0.005, 0.5, 0.995]);
  // exposure moves the median toward 0.46 in display terms (≈ linear 0.18)
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const exposure = Math.max(-2, Math.min(2, Math.log2(0.18 / Math.max(0.005, lin(Math.max(0.02, p50))))));
  const k = 2 ** exposure;
  const hiAfter = Math.min(1, p99 * Math.sqrt(k));
  const loAfter = p01 * Math.sqrt(k);
  const r = (v: number) => Math.round(Math.max(-100, Math.min(100, v)));
  return {
    exposure: +exposure.toFixed(2),
    contrast: r((0.75 - (hiAfter - loAfter)) * 40),
    highlights: r(hiAfter > 0.96 ? -45 : -15),
    shadows: r(loAfter < 0.06 ? 35 : 15),
    whites: r((0.97 - hiAfter) * 90),
    blacks: r((0.02 - loAfter) * 300),
    vibrance: 10,
  };
}

/** Dominant near-horizontal or near-vertical edge angle, in degrees, to level the horizon. */
export function autoStraighten(p: Pixels): number {
  const g = grey(p), w = p.width, h = p.height;
  const bins = new Float32Array(181); // −45..45 in 0.5° steps
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    // Sobel gradients: finer angle resolution than plain neighbour differences
    const gx = (g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1]) - (g[i - w - 1] + 2 * g[i - 1] + g[i + w - 1]);
    const gy = (g[i + w - 1] + 2 * g[i + w] + g[i + w + 1]) - (g[i - w - 1] + 2 * g[i - w] + g[i - w + 1]);
    const mag = Math.hypot(gx, gy);
    if (mag < 0.3) continue;
    // edge direction is perpendicular to the gradient
    let a = (Math.atan2(gy, gx) * 180) / Math.PI + 90;
    a = ((a % 180) + 180) % 180;             // 0..180, 0 = horizontal edge
    let dev = a > 90 ? a - 180 : a;           // −90..90 from horizontal
    if (Math.abs(dev) > 45) dev = dev > 0 ? dev - 90 : dev + 90; // vertical edges count too
    if (Math.abs(dev) > 20) continue;
    bins[Math.round((dev + 45) * 2)] += mag;
  }
  // smooth and find the peak
  let best = 90, bestV = -1;
  for (let i = 2; i < bins.length - 2; i++) {
    const v = bins[i - 2] + 2 * bins[i - 1] + 3 * bins[i] + 2 * bins[i + 1] + bins[i + 2];
    if (v > bestV) { bestV = v; best = i; }
  }
  const angle = best / 2 - 45;
  // rotating by −angle levels the dominant line
  return Math.abs(angle) < 0.25 ? 0 : +(-angle).toFixed(1);
}

/** Small dark specks on smooth areas (sensor dust). Returns centres and radii as fractions. */
export function detectDust(p: Pixels, max = 12): { x: number; y: number; r: number }[] {
  const g = grey(p), w = p.width, h = p.height;
  const blur = boxBlur(g, w, h, 4);
  const smooth = boxBlur(g.map((v, i) => Math.abs(v - blur[i])), w, h, 6);
  const found: { x: number; y: number; r: number; s: number }[] = [];
  for (let y = 6; y < h - 6; y += 2) for (let x = 6; x < w - 6; x += 2) {
    const i = y * w + x;
    const dip = blur[i] - g[i];
    if (dip < 0.035 || smooth[i] > 0.02 || blur[i] < 0.25) continue;
    // local minimum
    let isMin = true;
    for (let dy = -2; dy <= 2 && isMin; dy++) for (let dx = -2; dx <= 2; dx++) if (g[i + dy * w + dx] < g[i]) { isMin = false; break; }
    if (isMin) found.push({ x: x / w, y: y / h, r: 6 / Math.max(w, h), s: dip });
  }
  found.sort((a, b) => b.s - a.s);
  const out: { x: number; y: number; r: number }[] = [];
  for (const f of found) {
    if (out.some((o) => Math.hypot(o.x - f.x, (o.y - f.y) * (h / w)) < 0.03)) continue;
    out.push({ x: f.x, y: f.y, r: f.r });
    if (out.length >= max) break;
  }
  return out;
}

function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    let acc = 0, n = 0;
    for (let x = -r; x < w; x++) {
      if (x + r < w) { acc += src[y * w + x + r]; n++; }
      if (x - r - 1 >= 0) { acc -= src[y * w + x - r - 1]; n--; }
      if (x >= 0) tmp[y * w + x] = acc / n;
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0, n = 0;
    for (let y = -r; y < h; y++) {
      if (y + r < h) { acc += tmp[(y + r) * w + x]; n++; }
      if (y - r - 1 >= 0) { acc -= tmp[(y - r - 1) * w + x]; n--; }
      if (y >= 0) out[y * w + x] = acc / n;
    }
  }
  return out;
}

/** Variance of the Laplacian: a standard focus measure. */
export function sharpness(p: Pixels): number {
  const g = grey(p), w = p.width, h = p.height;
  let sum = 0, sum2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const lap = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
    sum += lap; sum2 += lap * lap; n++;
  }
  const mean = sum / Math.max(1, n);
  return +(1e4 * (sum2 / Math.max(1, n) - mean * mean)).toFixed(2);
}

/** 64-bit difference hash: robust to resizing and mild edits, used to find duplicates. */
export function dHash(p: Pixels): string {
  const W = 9, H = 8, g = grey(p);
  const cell = (cx: number, cy: number) => {
    const x0 = Math.floor((cx / W) * p.width), x1 = Math.max(x0 + 1, Math.floor(((cx + 1) / W) * p.width));
    const y0 = Math.floor((cy / H) * p.height), y1 = Math.max(y0 + 1, Math.floor(((cy + 1) / H) * p.height));
    let s = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += g[y * p.width + x]; n++; }
    return s / n;
  };
  let bits = '';
  for (let y = 0; y < H; y++) for (let x = 0; x < W - 1; x++) bits += cell(x, y) > cell(x + 1, y) ? '1' : '0';
  let hex = '';
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}

export function hamming(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) { d += x & 1; x >>= 1; }
  }
  return d;
}

/** Groups items whose hashes differ by at most `threshold` bits. */
export function groupDuplicates<T extends { id: string; dhash?: string }>(items: T[], threshold = 6): T[][] {
  const seen = new Set<string>();
  const groups: T[][] = [];
  for (const a of items) {
    if (!a.dhash || seen.has(a.id)) continue;
    const g = [a];
    for (const b of items) if (b !== a && b.dhash && !seen.has(b.id) && hamming(a.dhash, b.dhash) <= threshold) g.push(b);
    if (g.length > 1) { g.forEach((x) => seen.add(x.id)); groups.push(g); }
  }
  return groups;
}

/**
 * Exposure fusion (Mertens et al.): blend bracketed shots by per-pixel weights for
 * contrast, saturation and well-exposedness. Weights are smoothed to avoid seams.
 * All inputs must share one size.
 */
export function exposureFusion(images: Pixels[]): Uint8ClampedArray {
  const { width: w, height: h } = images[0];
  const n = w * h;
  const weights = images.map((img) => {
    const g = grey(img);
    const wt = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i % w, y = (i / w) | 0;
      const lap = x > 0 && y > 0 && x < w - 1 && y < h - 1 ? Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]) : 0;
      const r = img.data[i * 4] / 255, gg = img.data[i * 4 + 1] / 255, b = img.data[i * 4 + 2] / 255;
      const m = (r + gg + b) / 3;
      const sat = Math.sqrt(((r - m) ** 2 + (gg - m) ** 2 + (b - m) ** 2) / 3);
      const wellExp = Math.exp(-((r - 0.5) ** 2) / 0.08) * Math.exp(-((gg - 0.5) ** 2) / 0.08) * Math.exp(-((b - 0.5) ** 2) / 0.08);
      wt[i] = (lap * 4 + 0.05) * (sat + 0.05) * (wellExp + 1e-4);
    }
    return boxBlur(boxBlur(wt, w, h, Math.max(2, Math.round(Math.max(w, h) / 200))), w, h, Math.max(2, Math.round(Math.max(w, h) / 200)));
  });
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    let sw = 0, r = 0, g = 0, b = 0;
    for (let k = 0; k < images.length; k++) {
      const wk = weights[k][i];
      sw += wk;
      r += images[k].data[i * 4] * wk; g += images[k].data[i * 4 + 1] * wk; b += images[k].data[i * 4 + 2] * wk;
    }
    sw = sw || 1;
    out[i * 4] = r / sw; out[i * 4 + 1] = g / sw; out[i * 4 + 2] = b / sw; out[i * 4 + 3] = 255;
  }
  return out;
}

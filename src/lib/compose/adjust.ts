// Adjustment layers and destructive filters for Compose. Everything works on
// straight (unpremultiplied) RGBA bytes from getImageData.

import { boxBlur, guidedFilter } from '@/lib/vision';

export type Adjustment =
  | { kind: 'brightness'; brightness: number; contrast: number }
  | { kind: 'levels'; inBlack: number; inWhite: number; gamma: number; outBlack: number; outWhite: number }
  | { kind: 'curves'; rgb: [number, number][]; r: [number, number][]; g: [number, number][]; b: [number, number][] }
  | { kind: 'exposure'; exposure: number; offset: number; gamma: number }
  | { kind: 'vibrance'; vibrance: number; saturation: number }
  | { kind: 'hueSat'; hue: number; saturation: number; lightness: number; colorize: boolean }
  | { kind: 'colorBalance'; shadows: [number, number, number]; midtones: [number, number, number]; highlights: [number, number, number]; preserve: boolean }
  | { kind: 'bw'; reds: number; yellows: number; greens: number; cyans: number; blues: number; magentas: number; tint: boolean; tintColor: string }
  | { kind: 'photoFilter'; color: string; density: number; preserve: boolean }
  | { kind: 'channelMixer'; red: [number, number, number]; green: [number, number, number]; blue: [number, number, number]; mono: boolean }
  | { kind: 'invert' }
  | { kind: 'posterize'; levels: number }
  | { kind: 'threshold'; level: number }
  | { kind: 'gradientMap'; from: string; to: string; reverse: boolean }
  | { kind: 'selectiveColor'; target: 'reds' | 'yellows' | 'greens' | 'cyans' | 'blues' | 'magentas'; cyan: number; magenta: number; yellow: number; black: number };

export type AdjustKind = Adjustment['kind'];

export const ADJUSTMENTS: { kind: AdjustKind; label: string; icon: string }[] = [
  { kind: 'brightness', label: 'Brightness/Contrast', icon: 'sun' },
  { kind: 'levels', label: 'Levels', icon: 'levels' },
  { kind: 'curves', label: 'Curves', icon: 'curve' },
  { kind: 'exposure', label: 'Exposure', icon: 'exposure' },
  { kind: 'vibrance', label: 'Vibrance', icon: 'vibrance' },
  { kind: 'hueSat', label: 'Hue/Saturation', icon: 'hue' },
  { kind: 'colorBalance', label: 'Color Balance', icon: 'balance' },
  { kind: 'bw', label: 'Black & White', icon: 'bw' },
  { kind: 'photoFilter', label: 'Photo Filter', icon: 'photoFilter' },
  { kind: 'channelMixer', label: 'Channel Mixer', icon: 'mixer' },
  { kind: 'selectiveColor', label: 'Selective Color', icon: 'selective' },
  { kind: 'invert', label: 'Invert', icon: 'invert' },
  { kind: 'posterize', label: 'Posterize', icon: 'posterize' },
  { kind: 'threshold', label: 'Threshold', icon: 'threshold' },
  { kind: 'gradientMap', label: 'Gradient Map', icon: 'gradientMap' },
];

export function defaultAdjustment(kind: AdjustKind): Adjustment {
  switch (kind) {
    case 'brightness': return { kind, brightness: 0, contrast: 0 };
    case 'levels': return { kind, inBlack: 0, inWhite: 255, gamma: 1, outBlack: 0, outWhite: 255 };
    case 'curves': return { kind, rgb: [[0, 0], [255, 255]], r: [[0, 0], [255, 255]], g: [[0, 0], [255, 255]], b: [[0, 0], [255, 255]] };
    case 'exposure': return { kind, exposure: 0, offset: 0, gamma: 1 };
    case 'vibrance': return { kind, vibrance: 0, saturation: 0 };
    case 'hueSat': return { kind, hue: 0, saturation: 0, lightness: 0, colorize: false };
    case 'colorBalance': return { kind, shadows: [0, 0, 0], midtones: [0, 0, 0], highlights: [0, 0, 0], preserve: true };
    case 'bw': return { kind, reds: 40, yellows: 60, greens: 40, cyans: 60, blues: 20, magentas: 80, tint: false, tintColor: '#e1d3b3' };
    case 'photoFilter': return { kind, color: '#ec8a00', density: 25, preserve: true };
    case 'channelMixer': return { kind, red: [100, 0, 0], green: [0, 100, 0], blue: [0, 0, 100], mono: false };
    case 'invert': return { kind };
    case 'posterize': return { kind, levels: 4 };
    case 'threshold': return { kind, level: 128 };
    case 'gradientMap': return { kind, from: '#000000', to: '#ffffff', reverse: false };
    case 'selectiveColor': return { kind, target: 'reds', cyan: 0, magenta: 0, yellow: 0, black: 0 };
  }
}

export const labelOf = (kind: AdjustKind) => ADJUSTMENTS.find((a) => a.kind === kind)?.label ?? kind;

const clamp = (v: number, lo = 0, hi = 255) => (v < lo ? lo : v > hi ? hi : v);
export const hexToRgb = (hex: string): [number, number, number] => {
  const v = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
export const rgbToHex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(clamp(v)).toString(16).padStart(2, '0')).join('')}`;

/** Monotone cubic interpolation through curve points, as a 256 entry table. */
export function curveLut(points: [number, number][]): Uint8ClampedArray {
  const pts = [...points].sort((a, b) => a[0] - b[0]);
  const lut = new Uint8ClampedArray(256);
  const n = pts.length;
  if (n < 2) { for (let i = 0; i < 256; i++) lut[i] = i; return lut; }
  const dx: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx.push(Math.max(1e-6, pts[i + 1][0] - pts[i][0])); m.push((pts[i + 1][1] - pts[i][1]) / dx[i]); }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  for (let x = 0; x < 256; x++) {
    if (x <= pts[0][0]) { lut[x] = pts[0][1]; continue; }
    if (x >= pts[n - 1][0]) { lut[x] = pts[n - 1][1]; continue; }
    let i = 0;
    while (i < n - 2 && x > pts[i + 1][0]) i++;
    const h = dx[i], u = (x - pts[i][0]) / h;
    const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u, h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2;
    lut[x] = h00 * pts[i][1] + h10 * h * t[i] + h01 * pts[i + 1][1] + h11 * h * t[i + 1];
  }
  return lut;
}

function rgb2hsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360 / 360;
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t: number) => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

/** Weight of a hue in one of six 60° families, used by B&W and Selective Color. */
function hueWeights(h: number) {
  const centres = [0, 60, 120, 180, 240, 300];
  return centres.map((c) => { const d = Math.min(Math.abs(h - c), 360 - Math.abs(h - c)); return Math.max(0, 1 - d / 60); });
}

/** Builds a per-pixel function for an adjustment. Table-driven where the math allows. */
export function adjuster(a: Adjustment): (r: number, g: number, b: number) => [number, number, number] {
  switch (a.kind) {
    case 'brightness': {
      const lut = new Uint8ClampedArray(256);
      const c = (a.contrast / 100) + 1, k = Math.tan((Math.min(0.999, Math.max(-0.999, a.contrast / 100)) + 1) * Math.PI / 4);
      for (let i = 0; i < 256; i++) {
        let v = i + a.brightness * (a.brightness > 0 ? (255 - i) / 255 : i / 255) * 1.0;
        v = (v - 127.5) * (a.contrast >= 0 ? k : c) + 127.5;
        lut[i] = v;
      }
      return (r, g, b) => [lut[r], lut[g], lut[b]];
    }
    case 'levels': {
      const lut = new Uint8ClampedArray(256);
      const span = Math.max(1, a.inWhite - a.inBlack);
      for (let i = 0; i < 256; i++) {
        const t = Math.min(1, Math.max(0, (i - a.inBlack) / span)) ** (1 / Math.max(0.01, a.gamma));
        lut[i] = a.outBlack + t * (a.outWhite - a.outBlack);
      }
      return (r, g, b) => [lut[r], lut[g], lut[b]];
    }
    case 'curves': {
      const all = curveLut(a.rgb), lr = curveLut(a.r), lg = curveLut(a.g), lb = curveLut(a.b);
      return (r, g, b) => [lr[all[r]], lg[all[g]], lb[all[b]]];
    }
    case 'exposure': {
      const lut = new Uint8ClampedArray(256);
      for (let i = 0; i < 256; i++) {
        const c = i / 255, lin = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        const v = Math.max(0, lin * 2 ** a.exposure + a.offset) ** (1 / Math.max(0.01, a.gamma));
        const s = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
        lut[i] = s * 255;
      }
      return (r, g, b) => [lut[r], lut[g], lut[b]];
    }
    case 'vibrance': return (r, g, b) => {
      const max = Math.max(r, g, b), min = Math.min(r, g, b), sat = (max - min) / 255;
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      const k = 1 + a.saturation / 100 + (a.vibrance / 100) * (1 - sat) * 1.2;
      return [y + (r - y) * k, y + (g - y) * k, y + (b - y) * k];
    };
    case 'hueSat': return (r, g, b) => {
      const [h, s, l] = rgb2hsl(r, g, b);
      let L = l, S = s, H = h + a.hue;
      if (a.colorize) { H = a.hue + 180; S = Math.max(0, Math.min(1, (a.saturation + 100) / 200 * 0.5 + 0.0)); }
      else S = a.saturation >= 0 ? s + (1 - s) * (a.saturation / 100) * s : s * (1 + a.saturation / 100);
      L = a.lightness >= 0 ? l + (1 - l) * a.lightness / 100 : l * (1 + a.lightness / 100);
      return hsl2rgb(H, Math.max(0, Math.min(1, S)), L);
    };
    case 'colorBalance': return (r, g, b) => {
      const y = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const ws = Math.max(0, 1 - y * 3) ** 1, wh = Math.max(0, y * 3 - 2), wm = 1 - ws - wh;
      const d = [0, 1, 2].map((c) => (a.shadows[c] * ws + a.midtones[c] * wm + a.highlights[c] * wh) * 0.9);
      let R = r + d[0], G = g + d[1], B = b + d[2];
      if (a.preserve) { const y2 = 0.299 * R + 0.587 * G + 0.114 * B, k = y * 255 - y2; R += k; G += k; B += k; }
      return [R, G, B];
    };
    case 'bw': {
      const weights = [a.reds, a.yellows, a.greens, a.cyans, a.blues, a.magentas];
      const tint = hexToRgb(a.tintColor);
      return (r, g, b) => {
        const [h, s] = rgb2hsl(r, g, b);
        const hw = hueWeights(h);
        let mix = 0;
        for (let i = 0; i < 6; i++) mix += hw[i] * (weights[i] - 50) / 50;
        const y = 0.299 * r + 0.587 * g + 0.114 * b;
        const v = y * (1 + mix * s * 0.9);
        if (!a.tint) return [v, v, v];
        const yt = Math.max(1, 0.299 * tint[0] + 0.587 * tint[1] + 0.114 * tint[2]);
        return [tint[0] * v / yt, tint[1] * v / yt, tint[2] * v / yt];
      };
    }
    case 'photoFilter': {
      const [fr, fg, fb] = hexToRgb(a.color), d = a.density / 100;
      return (r, g, b) => {
        let R = r + (r * fr / 255 - r) * d * 0.9 + (fr - r) * d * 0.1;
        let G = g + (g * fg / 255 - g) * d * 0.9 + (fg - g) * d * 0.1;
        let B = b + (b * fb / 255 - b) * d * 0.9 + (fb - b) * d * 0.1;
        if (a.preserve) {
          const y = 0.299 * r + 0.587 * g + 0.114 * b, y2 = 0.299 * R + 0.587 * G + 0.114 * B;
          if (y2 > 0) { const k = y / y2; R *= k; G *= k; B *= k; }
        }
        return [R, G, B];
      };
    }
    case 'channelMixer': return (r, g, b) => {
      const mix = (m: [number, number, number]) => (r * m[0] + g * m[1] + b * m[2]) / 100;
      if (a.mono) { const v = mix(a.red); return [v, v, v]; }
      return [mix(a.red), mix(a.green), mix(a.blue)];
    };
    case 'invert': return (r, g, b) => [255 - r, 255 - g, 255 - b];
    case 'posterize': {
      const n = Math.max(2, Math.min(255, Math.round(a.levels)));
      const lut = new Uint8ClampedArray(256);
      for (let i = 0; i < 256; i++) lut[i] = Math.round(Math.round(i / 255 * (n - 1)) / (n - 1) * 255);
      return (r, g, b) => [lut[r], lut[g], lut[b]];
    }
    case 'threshold': return (r, g, b) => { const v = 0.299 * r + 0.587 * g + 0.114 * b >= a.level ? 255 : 0; return [v, v, v]; };
    case 'gradientMap': {
      const [f0, f1, f2] = hexToRgb(a.reverse ? a.to : a.from), [t0, t1, t2] = hexToRgb(a.reverse ? a.from : a.to);
      return (r, g, b) => { const t = (0.299 * r + 0.587 * g + 0.114 * b) / 255; return [f0 + (t0 - f0) * t, f1 + (t1 - f1) * t, f2 + (t2 - f2) * t]; };
    }
    case 'selectiveColor': {
      const idx = ['reds', 'yellows', 'greens', 'cyans', 'blues', 'magentas'].indexOf(a.target);
      return (r, g, b) => {
        const [h, s] = rgb2hsl(r, g, b);
        const w = hueWeights(h)[idx] * s;
        if (w <= 0) return [r, g, b];
        // CMY shifts darken their complementary RGB channel; black darkens all three
        const k = (v: number) => v / 100 * w;
        return [r - 255 * k(a.cyan) * 0.6 - r * k(a.black) * 0.6, g - 255 * k(a.magenta) * 0.6 - g * k(a.black) * 0.6, b - 255 * k(a.yellow) * 0.6 - b * k(a.black) * 0.6];
      };
    }
  }
}

/** Applies an adjustment to RGBA bytes in place. `weight` (0..255 per pixel) limits it, e.g. to a mask. */
export function applyAdjustment(data: Uint8ClampedArray, a: Adjustment, weight?: Uint8ClampedArray | Uint8Array, opacity = 1) {
  const fn = adjuster(a);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    if (!data[i + 3]) continue;
    const w = (weight ? weight[p] / 255 : 1) * opacity;
    if (w <= 0) continue;
    const [r, g, b] = fn(data[i], data[i + 1], data[i + 2]);
    data[i] = data[i] + (clamp(r) - data[i]) * w;
    data[i + 1] = data[i + 1] + (clamp(g) - data[i + 1]) * w;
    data[i + 2] = data[i + 2] + (clamp(b) - data[i + 2]) * w;
  }
}

// ---------------------------------------------------------------------------
// filters

export type FilterId = 'gaussian' | 'motion' | 'unsharp' | 'noise' | 'reduceNoise' | 'median' | 'highPass' | 'findEdges' | 'emboss' | 'mosaic' | 'solarize' | 'oilPaint' | 'vignette' | 'clouds'
  | 'box' | 'radialBlur' | 'surfaceBlur' | 'twirl' | 'pinch' | 'spherize' | 'wave' | 'ripple' | 'offset' | 'minimum' | 'maximum' | 'glowingEdges' | 'smartSharpen';
export type FilterParam = { key: string; label: string; min: number; max: number; step?: number; def: number; unit?: string };
export const FILTERS: { id: FilterId; label: string; group: string; params: FilterParam[] }[] = [
  { id: 'gaussian', label: 'Gaussian Blur', group: 'Blur', params: [{ key: 'radius', label: 'Radius', min: 0.5, max: 250, step: 0.5, def: 6, unit: 'px' }] },
  { id: 'motion', label: 'Motion Blur', group: 'Blur', params: [{ key: 'angle', label: 'Angle', min: -90, max: 90, def: 0, unit: '°' }, { key: 'distance', label: 'Distance', min: 1, max: 400, def: 30, unit: 'px' }] },
  { id: 'unsharp', label: 'Unsharp Mask', group: 'Sharpen', params: [{ key: 'amount', label: 'Amount', min: 1, max: 500, def: 120, unit: '%' }, { key: 'radius', label: 'Radius', min: 0.5, max: 50, step: 0.5, def: 1.5, unit: 'px' }, { key: 'threshold', label: 'Threshold', min: 0, max: 64, def: 2 }] },
  { id: 'highPass', label: 'High Pass', group: 'Other', params: [{ key: 'radius', label: 'Radius', min: 0.5, max: 100, step: 0.5, def: 8, unit: 'px' }] },
  { id: 'noise', label: 'Add Noise', group: 'Noise', params: [{ key: 'amount', label: 'Amount', min: 0, max: 100, def: 8, unit: '%' }, { key: 'mono', label: 'Monochromatic', min: 0, max: 1, def: 1 }] },
  { id: 'reduceNoise', label: 'Reduce Noise', group: 'Noise', params: [{ key: 'strength', label: 'Strength', min: 1, max: 10, def: 5 }, { key: 'radius', label: 'Radius', min: 1, max: 12, def: 3, unit: 'px' }] },
  { id: 'median', label: 'Median', group: 'Noise', params: [{ key: 'radius', label: 'Radius', min: 1, max: 4, def: 1, unit: 'px' }] },
  { id: 'findEdges', label: 'Find Edges', group: 'Stylize', params: [] },
  { id: 'emboss', label: 'Emboss', group: 'Stylize', params: [{ key: 'angle', label: 'Angle', min: -180, max: 180, def: 135, unit: '°' }, { key: 'height', label: 'Height', min: 1, max: 10, def: 2, unit: 'px' }, { key: 'amount', label: 'Amount', min: 1, max: 500, def: 100, unit: '%' }] },
  { id: 'oilPaint', label: 'Oil Paint', group: 'Stylize', params: [{ key: 'radius', label: 'Brush size', min: 2, max: 10, def: 4 }] },
  { id: 'solarize', label: 'Solarize', group: 'Stylize', params: [] },
  { id: 'mosaic', label: 'Mosaic', group: 'Pixelate', params: [{ key: 'size', label: 'Cell size', min: 2, max: 200, def: 16, unit: 'px' }] },
  { id: 'vignette', label: 'Vignette', group: 'Render', params: [{ key: 'amount', label: 'Amount', min: -100, max: 100, def: -40 }, { key: 'midpoint', label: 'Midpoint', min: 0, max: 100, def: 50 }] },
  { id: 'clouds', label: 'Clouds', group: 'Render', params: [{ key: 'scale', label: 'Scale', min: 10, max: 100, def: 50 }] },
  { id: 'box', label: 'Box Blur', group: 'Blur', params: [{ key: 'radius', label: 'Radius', min: 1, max: 200, def: 8, unit: 'px' }] },
  { id: 'radialBlur', label: 'Radial Blur (spin)', group: 'Blur', params: [{ key: 'amount', label: 'Amount', min: 1, max: 100, def: 10 }] },
  { id: 'surfaceBlur', label: 'Surface Blur', group: 'Blur', params: [{ key: 'radius', label: 'Radius', min: 1, max: 40, def: 6, unit: 'px' }, { key: 'threshold', label: 'Threshold', min: 1, max: 100, def: 15 }] },
  { id: 'smartSharpen', label: 'Smart Sharpen', group: 'Sharpen', params: [{ key: 'amount', label: 'Amount', min: 1, max: 300, def: 120, unit: '%' }, { key: 'radius', label: 'Radius', min: 0.5, max: 10, step: 0.5, def: 1, unit: 'px' }, { key: 'noise', label: 'Reduce noise', min: 0, max: 100, def: 10, unit: '%' }] },
  { id: 'twirl', label: 'Twirl', group: 'Distort', params: [{ key: 'angle', label: 'Angle', min: -999, max: 999, def: 50, unit: '°' }] },
  { id: 'pinch', label: 'Pinch', group: 'Distort', params: [{ key: 'amount', label: 'Amount', min: -100, max: 100, def: 50, unit: '%' }] },
  { id: 'spherize', label: 'Spherize', group: 'Distort', params: [{ key: 'amount', label: 'Amount', min: -100, max: 100, def: 60, unit: '%' }] },
  { id: 'wave', label: 'Wave', group: 'Distort', params: [{ key: 'length', label: 'Wavelength', min: 4, max: 400, def: 80, unit: 'px' }, { key: 'height', label: 'Amplitude', min: 1, max: 200, def: 12, unit: 'px' }] },
  { id: 'ripple', label: 'Ripple', group: 'Distort', params: [{ key: 'amount', label: 'Amount', min: 1, max: 100, def: 20 }, { key: 'size', label: 'Size', min: 2, max: 60, def: 10, unit: 'px' }] },
  { id: 'glowingEdges', label: 'Glowing Edges', group: 'Stylize', params: [{ key: 'brightness', label: 'Brightness', min: 10, max: 300, def: 120, unit: '%' }] },
  { id: 'offset', label: 'Offset', group: 'Other', params: [{ key: 'x', label: 'Horizontal', min: -2000, max: 2000, def: 100, unit: 'px' }, { key: 'y', label: 'Vertical', min: -2000, max: 2000, def: 0, unit: 'px' }] },
  { id: 'minimum', label: 'Minimum', group: 'Other', params: [{ key: 'radius', label: 'Radius', min: 1, max: 20, def: 2, unit: 'px' }] },
  { id: 'maximum', label: 'Maximum', group: 'Other', params: [{ key: 'radius', label: 'Radius', min: 1, max: 20, def: 2, unit: 'px' }] },
];

/** Resamples with an inverse mapping: for each output pixel, where to read from. */
function remap(src: Uint8ClampedArray, w: number, h: number, map: (x: number, y: number) => [number, number]) {
  const out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [sx, sy] = map(x, y);
    const fx = Math.min(w - 1, Math.max(0, sx)), fy = Math.min(h - 1, Math.max(0, sy));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
    const o = (y * w + x) * 4;
    for (let c = 0; c < 4; c++) {
      const a = src[(y0 * w + x0) * 4 + c] * (1 - tx) + src[(y0 * w + x1) * 4 + c] * tx;
      const b = src[(y1 * w + x0) * 4 + c] * (1 - tx) + src[(y1 * w + x1) * 4 + c] * tx;
      out[o + c] = a * (1 - ty) + b * ty;
    }
  }
  return out;
}

function planes(data: Uint8ClampedArray, n: number) {
  return [0, 1, 2].map((c) => { const p = new Float32Array(n); for (let i = 0; i < n; i++) p[i] = data[i * 4 + c]; return p; });
}
/** Three box passes approximate a gaussian with the given sigma. */
export function gaussianPlane(p: Float32Array, w: number, h: number, sigma: number) {
  const r = Math.max(1, Math.round(Math.sqrt((12 * sigma * sigma) / 3 + 1) / 2));
  return boxBlur(boxBlur(boxBlur(p, w, h, r), w, h, r), w, h, r);
}

/** Runs a filter on RGBA bytes and returns new bytes. Alpha is kept. */
export function runFilter(id: FilterId, src: Uint8ClampedArray, w: number, h: number, v: Record<string, number>, seed = 1): Uint8ClampedArray {
  const n = w * h;
  const out = new Uint8ClampedArray(src);
  switch (id) {
    case 'gaussian': {
      const sigma = v.radius / 2;
      // blur premultiplied colour so transparent edges do not bleed dark fringes
      const a = new Float32Array(n);
      for (let i = 0; i < n; i++) a[i] = src[i * 4 + 3] / 255;
      const ps = planes(src, n).map((p) => { for (let i = 0; i < n; i++) p[i] *= a[i]; return gaussianPlane(p, w, h, sigma); });
      const ab = gaussianPlane(a, w, h, sigma);
      for (let i = 0; i < n; i++) {
        const al = ab[i];
        out[i * 4 + 3] = al * 255;
        if (al > 0.001) for (let c = 0; c < 3; c++) out[i * 4 + c] = ps[c][i] / al;
      }
      return out;
    }
    case 'motion': {
      const steps = Math.max(2, Math.round(v.distance));
      const dx = Math.cos(v.angle * Math.PI / 180), dy = -Math.sin(v.angle * Math.PI / 180);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0, al = 0;
        for (let s = 0; s < steps; s++) {
          const t = s / (steps - 1) - 0.5;
          const xx = Math.min(w - 1, Math.max(0, Math.round(x + dx * t * v.distance))), yy = Math.min(h - 1, Math.max(0, Math.round(y + dy * t * v.distance)));
          const i = (yy * w + xx) * 4;
          r += src[i]; g += src[i + 1]; b += src[i + 2]; al += src[i + 3];
        }
        const o = (y * w + x) * 4;
        out[o] = r / steps; out[o + 1] = g / steps; out[o + 2] = b / steps; out[o + 3] = al / steps;
      }
      return out;
    }
    case 'unsharp': case 'highPass': {
      const ps = planes(src, n), sigma = v.radius / 2;
      ps.forEach((p, c) => {
        const bl = gaussianPlane(p, w, h, sigma);
        for (let i = 0; i < n; i++) {
          const d = p[i] - bl[i];
          if (id === 'highPass') out[i * 4 + c] = 128 + d;
          else if (Math.abs(d) >= v.threshold) out[i * 4 + c] = p[i] + d * v.amount / 100;
        }
      });
      return out;
    }
    case 'noise': {
      let s = seed >>> 0;
      const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
      const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
      const k = v.amount * 1.28;
      for (let i = 0; i < n; i++) {
        const m = gauss() * k;
        for (let c = 0; c < 3; c++) out[i * 4 + c] = src[i * 4 + c] + (v.mono ? m : gauss() * k);
      }
      return out;
    }
    case 'reduceNoise': {
      const ps = planes(src, n);
      const eps = (v.strength / 10) ** 2 * 400;
      ps.forEach((p, c) => {
        const q = guidedFilter(p, p, w, h, Math.round(v.radius), eps);
        for (let i = 0; i < n; i++) out[i * 4 + c] = q[i];
      });
      return out;
    }
    case 'median': {
      const r = Math.round(v.radius), win: number[] = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        for (let c = 0; c < 3; c++) {
          win.length = 0;
          for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
            const xx = Math.min(w - 1, Math.max(0, x + dx)), yy = Math.min(h - 1, Math.max(0, y + dy));
            win.push(src[(yy * w + xx) * 4 + c]);
          }
          win.sort((a, b) => a - b);
          out[(y * w + x) * 4 + c] = win[win.length >> 1];
        }
      }
      return out;
    }
    case 'findEdges': {
      for (let c = 0; c < 3; c++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const at = (xx: number, yy: number) => src[(Math.min(h - 1, Math.max(0, yy)) * w + Math.min(w - 1, Math.max(0, xx))) * 4 + c];
        const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
        const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
        out[(y * w + x) * 4 + c] = 255 - Math.min(255, Math.hypot(gx, gy) / 2);
      }
      return out;
    }
    case 'emboss': {
      const dx = Math.round(Math.cos(v.angle * Math.PI / 180) * v.height), dy = Math.round(-Math.sin(v.angle * Math.PI / 180) * v.height);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const a = (Math.min(h - 1, Math.max(0, y - dy)) * w + Math.min(w - 1, Math.max(0, x - dx))) * 4;
        const b = (Math.min(h - 1, Math.max(0, y + dy)) * w + Math.min(w - 1, Math.max(0, x + dx))) * 4;
        const la = 0.299 * src[a] + 0.587 * src[a + 1] + 0.114 * src[a + 2];
        const lb = 0.299 * src[b] + 0.587 * src[b + 1] + 0.114 * src[b + 2];
        const val = 128 + (la - lb) * v.amount / 100;
        const o = (y * w + x) * 4;
        out[o] = out[o + 1] = out[o + 2] = val;
      }
      return out;
    }
    case 'oilPaint': {
      // Kuwahara: each pixel takes the mean of the calmest of four quadrants
      const r = Math.round(v.radius);
      const ps = planes(src, n);
      const lum = new Float32Array(n);
      for (let i = 0; i < n; i++) lum[i] = 0.299 * ps[0][i] + 0.587 * ps[1][i] + 0.114 * ps[2][i];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let best = Infinity, mr = 0, mg = 0, mb = 0;
        for (const [qx, qy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          let s = 0, s2 = 0, sr = 0, sg = 0, sb = 0, k = 0;
          for (let j = 0; j <= r; j++) for (let i = 0; i <= r; i++) {
            const xx = Math.min(w - 1, Math.max(0, x + i * qx)), yy = Math.min(h - 1, Math.max(0, y + j * qy)), p = yy * w + xx;
            s += lum[p]; s2 += lum[p] * lum[p]; sr += ps[0][p]; sg += ps[1][p]; sb += ps[2][p]; k++;
          }
          const variance = s2 / k - (s / k) ** 2;
          if (variance < best) { best = variance; mr = sr / k; mg = sg / k; mb = sb / k; }
        }
        const o = (y * w + x) * 4;
        out[o] = mr; out[o + 1] = mg; out[o + 2] = mb;
      }
      return out;
    }
    case 'solarize':
      for (let i = 0; i < n * 4; i++) if ((i & 3) !== 3 && src[i] > 127) out[i] = 255 - src[i];
      return out;
    case 'mosaic': {
      const s = Math.max(2, Math.round(v.size));
      for (let by = 0; by < h; by += s) for (let bx = 0; bx < w; bx += s) {
        let r = 0, g = 0, b = 0, a = 0, k = 0;
        for (let y = by; y < Math.min(h, by + s); y++) for (let x = bx; x < Math.min(w, bx + s); x++) { const i = (y * w + x) * 4; r += src[i]; g += src[i + 1]; b += src[i + 2]; a += src[i + 3]; k++; }
        for (let y = by; y < Math.min(h, by + s); y++) for (let x = bx; x < Math.min(w, bx + s); x++) { const i = (y * w + x) * 4; out[i] = r / k; out[i + 1] = g / k; out[i + 2] = b / k; out[i + 3] = a / k; }
      }
      return out;
    }
    case 'vignette': {
      const mid = 0.35 + v.midpoint / 100 * 0.6;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const dx = (x / w - 0.5) * 2, dy = (y / h - 0.5) * 2;
        const d = Math.sqrt(dx * dx + dy * dy) / Math.SQRT2;
        const t = Math.max(0, Math.min(1, (d - mid * 0.6) / (1 - mid * 0.6)));
        const k = t * t * (3 - 2 * t) * v.amount / 100;
        const o = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) out[o + c] = k < 0 ? src[o + c] * (1 + k) : src[o + c] + (255 - src[o + c]) * k;
      }
      return out;
    }
    case 'box': {
      const r = Math.round(v.radius);
      planes(src, n).forEach((p, c) => { const b = boxBlur(p, w, h, r); for (let i = 0; i < n; i++) out[i * 4 + c] = b[i]; });
      return out;
    }
    case 'radialBlur': {
      const cx = w / 2, cy = h / 2, steps = 12, span = v.amount / 100 * 0.35;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy), a0 = Math.atan2(dy, dx);
        let R = 0, G = 0, B = 0;
        for (let s2 = 0; s2 < steps; s2++) {
          const a = a0 + (s2 / (steps - 1) - 0.5) * span;
          const xx = Math.min(w - 1, Math.max(0, Math.round(cx + Math.cos(a) * r))), yy = Math.min(h - 1, Math.max(0, Math.round(cy + Math.sin(a) * r)));
          const i = (yy * w + xx) * 4; R += src[i]; G += src[i + 1]; B += src[i + 2];
        }
        const o = (y * w + x) * 4; out[o] = R / steps; out[o + 1] = G / steps; out[o + 2] = B / steps;
      }
      return out;
    }
    case 'surfaceBlur': {
      const eps = (v.threshold / 100) ** 2 * 255 * 255 * 0.5;
      planes(src, n).forEach((p, c) => { const q = guidedFilter(p, p, w, h, Math.round(v.radius), eps); for (let i = 0; i < n; i++) out[i * 4 + c] = q[i]; });
      return out;
    }
    case 'smartSharpen': {
      const ps = planes(src, n), eps = (v.noise / 100) ** 2 * 900 + 1;
      ps.forEach((p, c) => {
        const smooth = guidedFilter(p, p, w, h, 1, eps);
        const bl = gaussianPlane(smooth, w, h, v.radius);
        for (let i = 0; i < n; i++) out[i * 4 + c] = smooth[i] + (smooth[i] - bl[i]) * v.amount / 100;
      });
      return out;
    }
    case 'twirl': {
      const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2, ang = v.angle * Math.PI / 180;
      return remap(src, w, h, (x, y) => { const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy); if (r >= R) return [x, y]; const a = Math.atan2(dy, dx) + ang * (1 - r / R) ** 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
    }
    case 'pinch': case 'spherize': {
      const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2, k = v.amount / 100 * (id === 'pinch' ? -1 : 1);
      return remap(src, w, h, (x, y) => {
        const dx = (x - cx) / R, dy = (y - cy) / R, r = Math.hypot(dx, dy);
        if (r >= 1 || r === 0) return [x, y];
        const nr = k > 0 ? r ** (1 + k * 0.8) / r : r ** (1 / (1 - k * 0.8)) / r;
        return [cx + dx * nr * R, cy + dy * nr * R];
      });
    }
    case 'wave': return remap(src, w, h, (x, y) => [x + Math.sin((y / v.length) * Math.PI * 2) * v.height, y + Math.sin((x / v.length) * Math.PI * 2) * v.height * 0.5]);
    case 'ripple': return remap(src, w, h, (x, y) => [x + Math.sin(y / v.size * 2) * v.amount / 10, y + Math.cos(x / v.size * 2) * v.amount / 10]);
    case 'offset': {
      const ox = Math.round(v.x), oy = Math.round(v.y);
      return remap(src, w, h, (x, y) => [((x - ox) % w + w) % w, ((y - oy) % h + h) % h]);
    }
    case 'minimum': case 'maximum': {
      const r = Math.round(v.radius), max = id === 'maximum';
      const tmp = new Uint8ClampedArray(src);
      for (let pass = 0; pass < 2; pass++) {
        const from = pass ? tmp.slice() : src, to = pass ? out : tmp;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
          let m = max ? 0 : 255;
          for (let k = -r; k <= r; k++) {
            const xx = pass ? x : Math.min(w - 1, Math.max(0, x + k)), yy = pass ? Math.min(h - 1, Math.max(0, y + k)) : y;
            const val = from[(yy * w + xx) * 4 + c];
            m = max ? Math.max(m, val) : Math.min(m, val);
          }
          to[(y * w + x) * 4 + c] = m;
        }
      }
      return out;
    }
    case 'glowingEdges': {
      const edges = runFilter('findEdges', src, w, h, {});
      for (let i = 0; i < n * 4; i++) if ((i & 3) !== 3) out[i] = Math.min(255, (255 - edges[i]) * v.brightness / 100 * 1.6);
      return out;
    }
    case 'clouds': {
      // value noise in octaves, mixed between black and white
      let s = seed >>> 0;
      const grid = 64, rnd = new Float32Array(grid * grid);
      for (let i = 0; i < rnd.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; rnd[i] = s / 4294967296; }
      const noise = (x: number, y: number) => {
        const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0;
        const at = (i: number, j: number) => rnd[((j & 63) * grid) + (i & 63)];
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
      };
      const base = Math.max(w, h) / (2 + (100 - v.scale) / 10);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let val = 0, amp = 0.5, f = 1 / base;
        for (let o = 0; o < 6; o++) { val += noise(x * f, y * f) * amp; amp /= 2; f *= 2; }
        const i = (y * w + x) * 4;
        out[i] = out[i + 1] = out[i + 2] = val * 255; out[i + 3] = 255;
      }
      return out;
    }
  }
}

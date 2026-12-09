// Document presets, units and templates for the New Document dialog.

import { DEFAULT_TEXT, MAX_EDGE, MAX_PIXELS, filledCanvas, makeCanvas, ctx2d, newDoc, pixelLayer, shapeLayer, textLayer, type Doc, type TextProps } from './doc';

export type Unit = 'px' | 'in' | 'cm' | 'mm' | 'pt' | 'pc';
export type ResUnit = 'ppi' | 'ppcm';
export const UNITS: { id: Unit; label: string }[] = [
  { id: 'px', label: 'Pixels' }, { id: 'in', label: 'Inches' }, { id: 'cm', label: 'Centimeters' },
  { id: 'mm', label: 'Millimeters' }, { id: 'pt', label: 'Points' }, { id: 'pc', label: 'Picas' },
];
const PER_INCH: Record<Exclude<Unit, 'px'>, number> = { in: 1, cm: 2.54, mm: 25.4, pt: 72, pc: 6 };

/** Pixels for a length in `unit` at `ppi`. */
export function toPx(value: number, unit: Unit, ppi: number) {
  return Math.max(1, Math.round(unit === 'px' ? value : (value / PER_INCH[unit]) * ppi));
}
/** Length in `unit` for a pixel count at `ppi`, rounded for display. */
export function fromPx(px: number, unit: Unit, ppi: number) {
  if (unit === 'px') return px;
  // precision that survives the round trip through whole pixels at print resolutions
  const k = { in: 100, cm: 100, mm: 10, pt: 10, pc: 100 }[unit];
  return Math.round((px / ppi) * PER_INCH[unit] * k) / k;
}

export type Background = 'white' | 'black' | 'bg' | 'transparent' | 'custom';
export const BACKGROUNDS: { id: Background; label: string }[] = [
  { id: 'white', label: 'White' }, { id: 'black', label: 'Black' }, { id: 'bg', label: 'Background color' },
  { id: 'transparent', label: 'Transparent' }, { id: 'custom', label: 'Custom…' },
];

export type DocSpec = { name: string; width: number; height: number; ppi: number; unit: Unit; background: Background; custom: string };
export type Preset = { name: string; width: number; height: number; ppi: number; unit: Unit };

const p = (name: string, w: number, h: number, unit: Unit, ppi: number): Preset =>
  ({ name, width: toPx(w, unit, ppi), height: toPx(h, unit, ppi), ppi, unit });

export const CATEGORIES = [
  { id: 'recent', label: 'Recent' }, { id: 'saved', label: 'Saved' }, { id: 'photo', label: 'Photo' }, { id: 'print', label: 'Print' },
  { id: 'art', label: 'Art & Illustration' }, { id: 'web', label: 'Web' }, { id: 'mobile', label: 'Mobile' }, { id: 'film', label: 'Film & Video' },
] as const;
export type Category = typeof CATEGORIES[number]['id'];

export const PRESETS: Record<Exclude<Category, 'recent' | 'saved'>, Preset[]> = {
  photo: [
    p('Landscape, 6 × 4', 6, 4, 'in', 300), p('Portrait, 4 × 6', 4, 6, 'in', 300),
    p('Landscape, 7 × 5', 7, 5, 'in', 300), p('Portrait, 5 × 7', 5, 7, 'in', 300),
    p('Landscape, 10 × 8', 10, 8, 'in', 300), p('Portrait, 8 × 10', 8, 10, 'in', 300),
    p('Square, 8 × 8', 8, 8, 'in', 300), p('Camera 3:2', 6000, 4000, 'px', 300),
    p('Landscape, 11 × 14', 14, 11, 'in', 300), p('Panorama, 3:1', 9000, 3000, 'px', 300),
  ],
  print: [
    p('Letter', 8.5, 11, 'in', 300), p('Legal', 8.5, 14, 'in', 300), p('Tabloid', 11, 17, 'in', 300), p('A4', 210, 297, 'mm', 300),
    p('A3', 297, 420, 'mm', 300), p('A5', 148, 210, 'mm', 300), p('A6', 105, 148, 'mm', 300), p('B5', 176, 250, 'mm', 300),
    p('Business card', 3.5, 2, 'in', 300), p('Postcard', 6, 4, 'in', 300), p('Poster, 18 × 24', 18, 24, 'in', 300), p('Flyer, half letter', 5.5, 8.5, 'in', 300),
  ],
  art: [
    p('Poster, 18 × 24', 18, 24, 'in', 300), p('Canvas, square', 3000, 3000, 'px', 300), p('Sketch, 1920 × 1080', 1920, 1080, 'px', 72),
    p('Comic page', 6.625, 10.25, 'in', 300), p('Book cover, 6 × 9', 6, 9, 'in', 300), p('Album cover', 3000, 3000, 'px', 300),
    p('Wallpaper, 4K', 3840, 2160, 'px', 72), p('Sticker, 3 × 3', 3, 3, 'in', 300),
  ],
  web: [
    p('Web, most common', 1366, 768, 'px', 72), p('Web, large', 1920, 1080, 'px', 72), p('Web, minimum', 1024, 768, 'px', 72), p('MacBook Pro 14"', 1512, 982, 'px', 72),
    p('iMac 27"', 2560, 1440, 'px', 72), p('Instagram post', 1080, 1080, 'px', 72), p('Instagram portrait', 1080, 1350, 'px', 72), p('Open Graph image', 1200, 630, 'px', 72),
    p('Facebook cover', 851, 315, 'px', 72), p('X header', 1500, 500, 'px', 72), p('LinkedIn banner', 1584, 396, 'px', 72), p('Pinterest pin', 1000, 1500, 'px', 72),
  ],
  mobile: [
    p('iPhone 15 Pro', 1179, 2556, 'px', 72), p('iPhone 15 Pro Max', 1290, 2796, 'px', 72), p('iPhone SE', 750, 1334, 'px', 72), p('Android, 1080p', 1080, 1920, 'px', 72),
    p('Android, large', 1440, 3200, 'px', 72), p('iPad Pro 12.9"', 2048, 2732, 'px', 72), p('iPad', 1620, 2160, 'px', 72), p('Apple Watch 45mm', 396, 484, 'px', 72),
    p('Story', 1080, 1920, 'px', 72), p('App icon', 1024, 1024, 'px', 72),
  ],
  film: [
    p('HDTV 1080p', 1920, 1080, 'px', 72), p('HDTV 720p', 1280, 720, 'px', 72), p('UHD 4K', 3840, 2160, 'px', 72), p('DCI 4K', 4096, 2160, 'px', 72),
    p('UHD 8K', 7680, 4320, 'px', 72), p('Vertical video', 1080, 1920, 'px', 72), p('YouTube thumbnail', 1280, 720, 'px', 72), p('Square video', 1080, 1080, 'px', 72),
    p('Cinemascope 2.39', 1920, 804, 'px', 72),
  ],
};

export const sizeLabel = (pr: Pick<Preset, 'width' | 'height' | 'ppi' | 'unit'>) => {
  const u = pr.unit === 'px' ? 'px' : pr.unit;
  return `${fromPx(pr.width, pr.unit, pr.ppi)} × ${fromPx(pr.height, pr.unit, pr.ppi)} ${u} @ ${pr.ppi} ppi`;
};

/** Why a size cannot be created, or null when it can. */
export function sizeProblem(w: number, h: number) {
  if (w > MAX_EDGE || h > MAX_EDGE) return `Each side is limited to ${MAX_EDGE.toLocaleString()} pixels.`;
  if (w * h > MAX_PIXELS) return `Documents are limited to ${MAX_PIXELS / 1_000_000} megapixels.`;
  return null;
}

export function backgroundColor(spec: Pick<DocSpec, 'background' | 'custom'>, bg: string) {
  return spec.background === 'white' ? '#ffffff' : spec.background === 'black' ? '#000000' : spec.background === 'bg' ? bg : spec.background === 'custom' ? spec.custom : null;
}

export function createDoc(spec: DocSpec, bg: string): Doc {
  return newDoc(spec.name.trim() || 'Untitled-1', spec.width, spec.height, backgroundColor(spec, bg), spec.ppi);
}

// ---------------------------------------------------------------------------
// recent sizes and saved presets, kept in localStorage

const RECENT_KEY = 'chromalab.compose.recentSizes';
const SAVED_KEY = 'chromalab.compose.savedPresets';
function read(key: string): Preset[] {
  try { const v = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(v) ? v.filter((x) => x && x.width > 0 && x.height > 0) : []; }
  catch { return []; }
}
function write(key: string, list: Preset[]) { try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* storage can be full or disabled */ } }
const same = (a: Preset, b: Preset) => a.width === b.width && a.height === b.height && a.ppi === b.ppi;

export const recentSizes = () => read(RECENT_KEY);
export function rememberSize(pr: Preset) { write(RECENT_KEY, [pr, ...read(RECENT_KEY).filter((x) => !same(x, pr))].slice(0, 12)); }
export const savedPresets = () => read(SAVED_KEY);
export function savePreset(pr: Preset) { write(SAVED_KEY, [...read(SAVED_KEY).filter((x) => x.name !== pr.name), pr].slice(-40)); }
export function deletePreset(name: string) { write(SAVED_KEY, read(SAVED_KEY).filter((x) => x.name !== name)); }

// ---------------------------------------------------------------------------
// templates: starter documents built from editable text and shape layers

export type Template = { id: string; name: string; category: Exclude<Category, 'recent' | 'saved'>; width: number; height: number; ppi: number; build: () => Doc };

const text = (content: string, size: number, color: string, extra: Partial<TextProps> = {}): TextProps =>
  ({ ...DEFAULT_TEXT, content, size, color, ...extra });

/** Text layer centred horizontally at `y` (its top edge). */
function centred(d: Doc, t: TextProps, y: number) {
  const l = textLayer({ ...t, align: 'center' }, 0, y);
  return { ...l, x: Math.round((d.width - l.canvas.width) / 2) };
}

function gradientLayer(w: number, h: number, stops: string[], name = 'Background') {
  const c = makeCanvas(w, h), g = ctx2d(c);
  const grad = g.createLinearGradient(0, 0, w * 0.4, h);
  stops.forEach((s, i) => grad.addColorStop(i / Math.max(1, stops.length - 1), s));
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  return pixelLayer(name, c);
}

function assemble(name: string, w: number, h: number, ppi: number, layers: Doc['layers']): Doc {
  const d = newDoc(name, w, h, null, ppi);
  return { ...d, layers, activeId: layers[layers.length - 1].id };
}

export const TEMPLATES: Template[] = [
  { id: 'flyer', name: 'Live music flyer', category: 'print', width: 1650, height: 2550, ppi: 300, build() {
    const w = this.width, h = this.height, d = newDoc('', w, h, null);
    return assemble(this.name, w, h, this.ppi, [
      pixelLayer('Paper', filledCanvas(w, h, '#efe6d2')),
      shapeLayer({ type: 'rect', w: w - 160, h: h - 160, fill: null, stroke: '#1d1d1b', strokeWidth: 10, radius: 0 }, 80, 80),
      centred(d, text('LIVE', 330, '#1d1d1b', { weight: 900, tracking: 40 }), 360),
      centred(d, text('MUSIC', 330, '#1d1d1b', { weight: 900, tracking: 40 }), 720),
      shapeLayer({ type: 'ellipse', w: 520, h: 520, fill: '#c8402e', stroke: null, strokeWidth: 0, radius: 0 }, (w - 520) / 2, 1200),
      centred(d, text('FRI 05\nDOORS 8 PM', 76, '#efe6d2', { weight: 700, leading: 1.25 }), 1370),
      centred(d, text('THE HARBOR ROOM · 12 DOCK STREET', 64, '#1d1d1b', { weight: 600, tracking: 60 }), 2100),
    ]);
  } },
  { id: 'card', name: 'Business card', category: 'print', width: 1050, height: 600, ppi: 300, build() {
    const w = this.width, h = this.height;
    return assemble(this.name, w, h, this.ppi, [
      pixelLayer('Card', filledCanvas(w, h, '#fbfaf7')),
      shapeLayer({ type: 'rect', w: 18, h: h, fill: '#2f6f5e', stroke: null, strokeWidth: 0, radius: 0 }, 0, 0),
      textLayer(text('Mara Okafor', 74, '#16181a', { weight: 700 }), 90, 150),
      textLayer(text('Landscape photographer', 40, '#5a6168', { weight: 500 }), 92, 250),
      textLayer(text('mara@example.com\n+1 555 0142\nmaraokafor.studio', 32, '#16181a', { weight: 500, leading: 1.45 }), 92, 360),
    ]);
  } },
  { id: 'poster', name: 'Exhibition poster', category: 'art', width: 1800, height: 2400, ppi: 150, build() {
    const w = this.width, h = this.height;
    return assemble(this.name, w, h, this.ppi, [
      gradientLayer(w, h, ['#16213a', '#3a2a5c', '#d0745a']),
      shapeLayer({ type: 'ellipse', w: 1100, h: 1100, fill: '#f2b766', stroke: null, strokeWidth: 0, radius: 0 }, (w - 1100) / 2, 520),
      textLayer(text('After\nHours', 260, '#fff6e8', { weight: 800, leading: 0.95 }), 140, 160),
      textLayer(text('Paintings and prints · 12 Mar – 30 Apr', 56, '#fff6e8', { weight: 500 }), 144, h - 220),
    ]);
  } },
  { id: 'og', name: 'Blog header', category: 'web', width: 1200, height: 630, ppi: 72, build() {
    const w = this.width, h = this.height;
    return assemble(this.name, w, h, this.ppi, [
      pixelLayer('Background', filledCanvas(w, h, '#111418')),
      shapeLayer({ type: 'rect', w: 120, h: 10, fill: '#5fb3a1', stroke: null, strokeWidth: 0, radius: 5 }, 80, 150),
      textLayer(text('How to grade golden\nhour without the orange', 64, '#f3f4f5', { weight: 700, leading: 1.15 }), 80, 200),
      textLayer(text('ChromaLab journal · 6 min read', 28, '#9aa3ab', { weight: 500 }), 82, 470),
    ]);
  } },
  { id: 'quote', name: 'Quote post', category: 'web', width: 1080, height: 1080, ppi: 72, build() {
    const w = this.width, h = this.height, d = newDoc('', w, h, null);
    return assemble(this.name, w, h, this.ppi, [
      pixelLayer('Background', filledCanvas(w, h, '#f4ede4')),
      centred(d, text('“', 260, '#c8402e', { weight: 800 }), 140),
      centred(d, text('Light is the\nfirst ingredient.', 92, '#1f1d1a', { weight: 700, leading: 1.15 }), 420),
      centred(d, text('— Studio notes', 38, '#6b645b', { weight: 500 }), 760),
    ]);
  } },
  { id: 'story', name: 'Sale story', category: 'mobile', width: 1080, height: 1920, ppi: 72, build() {
    const w = this.width, h = this.height, d = newDoc('', w, h, null);
    return assemble(this.name, w, h, this.ppi, [
      gradientLayer(w, h, ['#0f3d3a', '#1f6f63']),
      centred(d, text('Weekend', 96, '#e9f5f1', { weight: 500 }), 560),
      centred(d, text('SALE', 300, '#ffffff', { weight: 900 }), 680),
      shapeLayer({ type: 'rect', w: 560, h: 120, fill: '#f2c14e', stroke: null, strokeWidth: 0, radius: 60 }, (w - 560) / 2, 1120),
      centred(d, text('Up to 40% off', 56, '#14302b', { weight: 700 }), 1148),
    ]);
  } },
  { id: 'thumb', name: 'Video thumbnail', category: 'film', width: 1280, height: 720, ppi: 72, build() {
    const w = this.width, h = this.height;
    return assemble(this.name, w, h, this.ppi, [
      gradientLayer(w, h, ['#1b1b1f', '#33202a']),
      shapeLayer({ type: 'rect', w: 560, h: 720, fill: '#e8533f', stroke: null, strokeWidth: 0, radius: 0 }, 720, 0),
      textLayer(text('RAW vs\nJPEG', 150, '#ffffff', { weight: 900, leading: 0.95 }), 70, 170),
      textLayer(text('I tested both for 30 days', 44, '#f1d7cf', { weight: 600 }), 74, 540),
    ]);
  } },
  { id: 'title', name: 'Title card', category: 'film', width: 1920, height: 1080, ppi: 72, build() {
    const w = this.width, h = this.height, d = newDoc('', w, h, null);
    return assemble(this.name, w, h, this.ppi, [
      pixelLayer('Background', filledCanvas(w, h, '#0b0b0c')),
      centred(d, text('CHAPTER ONE', 40, '#a7a29a', { weight: 600, tracking: 400 }), 400),
      centred(d, text('The Long Exposure', 120, '#f4efe7', { weight: 300, font: 'Georgia' }), 470),
    ]);
  } },
  { id: 'print', name: 'Photo print with border', category: 'photo', width: 2400, height: 3000, ppi: 300, build() {
    const w = this.width, h = this.height;
    return assemble(this.name, w, h, this.ppi, [
      pixelLayer('Paper', filledCanvas(w, h, '#ffffff')),
      shapeLayer({ type: 'rect', w: w - 300, h: h - 700, fill: '#d9d6d0', stroke: null, strokeWidth: 0, radius: 0 }, 150, 150),
      textLayer(text('Place your photo above the grey frame and clip it (Ctrl Alt G)', 44, '#7a766f', { weight: 500 }), 150, h - 470),
      textLayer(text('Title, place, year', 64, '#2a2826', { weight: 600 }), 150, h - 360),
    ]);
  } },
];

export const templatesFor = (c: Category) => TEMPLATES.filter((t) => t.category === c);

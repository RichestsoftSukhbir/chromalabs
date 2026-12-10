// Document model for Compose, the layered editor.
// Documents are immutable: a canvas is never drawn into after it is placed in a
// layer, so every history step can share untouched layers with the previous one.

import type { Adjustment } from './adjust';

export const BLEND_MODES = [
  ['normal', 'Normal', 'source-over'],
  ['multiply', 'Multiply', 'multiply'],
  ['darken', 'Darken', 'darken'],
  ['color-burn', 'Color burn', 'color-burn'],
  ['screen', 'Screen', 'screen'],
  ['lighten', 'Lighten', 'lighten'],
  ['color-dodge', 'Color dodge', 'color-dodge'],
  ['linear-dodge', 'Linear dodge (add)', 'lighter'],
  ['overlay', 'Overlay', 'overlay'],
  ['soft-light', 'Soft light', 'soft-light'],
  ['hard-light', 'Hard light', 'hard-light'],
  ['difference', 'Difference', 'difference'],
  ['exclusion', 'Exclusion', 'exclusion'],
  ['hue', 'Hue', 'hue'],
  ['saturation', 'Saturation', 'saturation'],
  ['color', 'Color', 'color'],
  ['luminosity', 'Luminosity', 'luminosity'],
] as const;
export type BlendMode = typeof BLEND_MODES[number][0];
export const compositeOp = (mode: BlendMode): GlobalCompositeOperation =>
  (BLEND_MODES.find(([id]) => id === mode)?.[2] ?? 'source-over') as GlobalCompositeOperation;

/** `linked: false` lets the layer and its mask move independently (Photoshop's chain icon). */
export type LayerMask = { canvas: HTMLCanvasElement; x: number; y: number; enabled: boolean; linked?: boolean };
export type Styles = {
  shadow?: { color: string; opacity: number; angle: number; distance: number; size: number };
  stroke?: { color: string; size: number; opacity: number };
  glow?: { color: string; opacity: number; size: number };
  innerShadow?: { color: string; opacity: number; angle: number; distance: number; size: number };
  innerGlow?: { color: string; opacity: number; size: number };
  satin?: { color: string; opacity: number; angle: number; distance: number; size: number };
  colorOverlay?: { color: string; opacity: number };
  gradientOverlay?: { color: string; endColor: string; opacity: number; angle: number };
  patternOverlay?: { color: string; endColor: string; opacity: number; size: number; pattern: Pattern };
  bevel?: { opacity: number; size: number; angle: number; contour: number; texture: number };
};
export type StyleKind = keyof Styles;
export type Pattern = 'checker' | 'stripes' | 'dots';
export type FillSettings =
  | { kind: 'solid'; color: string }
  | { kind: 'gradient'; color: string; endColor: string; angle: number }
  | { kind: 'pattern'; color: string; endColor: string; size: number; pattern: Pattern };

export type TextProps = { content: string; font: string; size: number; color: string; weight: number; italic: boolean; align: 'left' | 'center' | 'right'; leading: number; tracking: number };
export type ShapeProps = { type: 'rect' | 'ellipse' | 'line' | 'polygon' | 'star'; w: number; h: number; fill: string | null; stroke: string | null; strokeWidth: number; radius: number; sides?: number };

type Base = {
  id: string; name: string; visible: boolean; locked: boolean;
  opacity: number; blend: BlendMode; clip: boolean; fillOpacity?: number;
  mask: LayerMask | null; styles: Styles;
  groupId?: string;
};
/** A filter kept on a smart object, re-applied whenever the object renders. */
export type SmartFilter = { id: string; filter: string; label: string; values: Record<string, number>; visible: boolean };
/**
 * Smart object: the untouched original pixels plus how they are placed (a 2D matrix from
 * source pixels to document pixels) and the filters on top. The layer's canvas is always
 * re-rendered from these, so scaling and rotating never lose quality.
 */
export type Smart = { source: HTMLCanvasElement; m: [number, number, number, number, number, number]; filters: SmartFilter[] };
export type PixelLayer = Base & { kind: 'pixel'; canvas: HTMLCanvasElement; x: number; y: number; fill?: FillSettings; smart?: Smart };
export type TextLayer = Base & { kind: 'text'; canvas: HTMLCanvasElement; x: number; y: number; text: TextProps };
export type ShapeLayer = Base & { kind: 'shape'; canvas: HTMLCanvasElement; x: number; y: number; shape: ShapeProps };
export type AdjustLayer = Base & { kind: 'adjust'; adjust: Adjustment };
export type Layer = PixelLayer | TextLayer | ShapeLayer | AdjustLayer;
export type RasterLayer = PixelLayer | TextLayer | ShapeLayer;

/** Selection coverage, one byte per document pixel. */
export type Selection = { data: Uint8Array; width: number; height: number };
export type LayerGroup = { id: string; name: string; visible: boolean };

export type Doc = {
  id: string; name: string; width: number; height: number;
  layers: Layer[]; activeId: string | null;
  groups?: LayerGroup[];
  selection: Selection | null;
  /** Print resolution in pixels per inch. Only affects physical size (PDF pages, PSD metadata). */
  ppi?: number;
};

export const MAX_EDGE = 10000;
export const MAX_PIXELS = 50_000_000;

export const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2));

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}
export const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

export function cloneCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = makeCanvas(src.width, src.height);
  ctx2d(c).drawImage(src, 0, 0);
  return c;
}

export function canvasFrom(source: CanvasImageSource & { width: number; height: number }): HTMLCanvasElement {
  const c = makeCanvas(source.width, source.height);
  ctx2d(c).drawImage(source, 0, 0);
  return c;
}

export function filledCanvas(w: number, h: number, color: string): HTMLCanvasElement {
  const c = makeCanvas(w, h), g = ctx2d(c);
  g.fillStyle = color; g.fillRect(0, 0, w, h);
  return c;
}

export function paintFill(g: CanvasRenderingContext2D, fill: FillSettings, x: number, y: number, w: number, h: number, zoom = 1) {
  if (fill.kind === 'solid') g.fillStyle = fill.color;
  if (fill.kind === 'gradient') {
    const a = fill.angle * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
    const radius = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
    const cx = x + w / 2, cy = y + h / 2;
    const gradient = g.createLinearGradient(cx - dx * radius, cy - dy * radius, cx + dx * radius, cy + dy * radius);
    gradient.addColorStop(0, fill.color);
    gradient.addColorStop(1, fill.endColor);
    g.fillStyle = gradient;
  }
  if (fill.kind === 'pattern') {
    const size = Math.max(2, Math.min(1024, Math.round(fill.size * zoom)));
    const tile = makeCanvas(size, size), t = ctx2d(tile), half = size / 2;
    t.fillStyle = fill.endColor; t.fillRect(0, 0, size, size);
    t.fillStyle = fill.color;
    if (fill.pattern === 'checker') { t.fillRect(0, 0, half, half); t.fillRect(half, half, half, half); }
    else if (fill.pattern === 'stripes') t.fillRect(0, 0, half, size);
    else { t.beginPath(); t.arc(half, half, size / 4, 0, 2 * Math.PI); t.fill(); }
    const pattern = g.createPattern(tile, 'repeat');
    pattern?.setTransform(new DOMMatrix().translate(x, y));
    g.fillStyle = pattern ?? fill.color;
  }
  g.fillRect(x, y, w, h);
}

export function renderFill(width: number, height: number, fill: FillSettings) {
  const canvas = makeCanvas(width, height);
  paintFill(ctx2d(canvas), fill, 0, 0, width, height);
  return canvas;
}

const base = (name: string): Base => ({ id: uid(), name, visible: true, locked: false, opacity: 100, blend: 'normal', clip: false, mask: null, styles: {} });

export function pixelLayer(name: string, canvas: HTMLCanvasElement, x = 0, y = 0): PixelLayer {
  return { ...base(name), kind: 'pixel', canvas, x, y };
}
export function adjustLayer(name: string, adjust: Adjustment): AdjustLayer {
  return { ...base(name), kind: 'adjust', adjust };
}

export const DEFAULT_TEXT: TextProps = { content: 'Your text', font: 'Inter Tight', size: 72, color: '#ffffff', weight: 600, italic: false, align: 'left', leading: 1.2, tracking: 0 };

export function renderText(t: TextProps): HTMLCanvasElement {
  const measure = ctx2d(makeCanvas(1, 1));
  const font = `${t.italic ? 'italic ' : ''}${t.weight} ${t.size}px "${t.font}", system-ui, sans-serif`;
  measure.font = font;
  const lines = t.content.split('\n');
  const spacing = t.tracking * t.size / 1000;
  const widths = lines.map((l) => measure.measureText(l).width + Math.max(0, l.length - 1) * spacing);
  const pad = Math.ceil(t.size * 0.3);
  const w = Math.ceil(Math.max(1, ...widths)) + pad * 2;
  const lineH = t.size * t.leading;
  const h = Math.ceil(lineH * lines.length + t.size * 0.4) + pad;
  const c = makeCanvas(w, h), g = ctx2d(c);
  g.font = font; g.fillStyle = t.color; g.textBaseline = 'top';
  if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${spacing}px`;
  lines.forEach((line, i) => {
    const x = t.align === 'left' ? pad : t.align === 'center' ? (w - widths[i]) / 2 : w - pad - widths[i];
    g.fillText(line, x, pad / 2 + i * lineH + (lineH - t.size) / 2);
  });
  return c;
}
export function textLayer(text: TextProps, x: number, y: number): TextLayer {
  return { ...base(text.content.split('\n')[0].slice(0, 40) || 'Text'), kind: 'text', canvas: renderText(text), x, y, text };
}

export function renderShape(s: ShapeProps): HTMLCanvasElement {
  const sw = s.stroke ? s.strokeWidth : 0;
  const pad = Math.ceil(sw / 2) + 1;
  const w = Math.max(1, Math.abs(s.w)), h = Math.max(1, Math.abs(s.h));
  const c = makeCanvas(w + pad * 2, h + pad * 2), g = ctx2d(c);
  g.translate(pad, pad);
  g.beginPath();
  if (s.type === 'rect') {
    const r = Math.min(s.radius, w / 2, h / 2);
    g.roundRect(0, 0, w, h, r);
  } else if (s.type === 'ellipse') g.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (s.type === 'polygon' || s.type === 'star') {
    const n = Math.max(3, Math.round(s.sides ?? 5)), pts = s.type === 'star' ? n * 2 : n;
    for (let i = 0; i < pts; i++) {
      const a = -Math.PI / 2 + (i / pts) * Math.PI * 2;
      const k = s.type === 'star' && i % 2 ? 0.45 : 1;
      const x = w / 2 + Math.cos(a) * (w / 2) * k, y = h / 2 + Math.sin(a) * (h / 2) * k;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath();
  } else {
    // a line runs from one corner of its box to the other
    const flip = Math.sign(s.w) !== Math.sign(s.h);
    g.moveTo(0, flip ? h : 0); g.lineTo(w, flip ? 0 : h);
  }
  if (s.fill && s.type !== 'line') { g.fillStyle = s.fill; g.fill(); }
  if (s.stroke && sw > 0) { g.strokeStyle = s.stroke; g.lineWidth = sw; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); }
  return c;
}
export function shapeLayer(shape: ShapeProps, x: number, y: number): ShapeLayer {
  const pad = Math.ceil((shape.stroke ? shape.strokeWidth : 0) / 2) + 1;
  const name = { rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', polygon: 'Polygon', star: 'Star' }[shape.type];
  return { ...base(name), kind: 'shape', canvas: renderShape(shape), x: x - pad, y: y - pad, shape };
}

export function newDoc(name: string, width: number, height: number, background: string | null, ppi = 72): Doc {
  const layer = pixelLayer(background ? 'Background' : 'Layer 1', background ? filledCanvas(width, height, background) : makeCanvas(width, height));
  return { id: uid(), name, width, height, layers: [layer], activeId: layer.id, selection: null, ppi };
}

export function docFromImage(name: string, image: CanvasImageSource & { width: number; height: number }): Doc {
  const layer = pixelLayer('Background', canvasFrom(image));
  return { id: uid(), name, width: image.width, height: image.height, layers: [layer], activeId: layer.id, selection: null };
}

export const isRaster = (l: Layer | undefined | null): l is RasterLayer => !!l && l.kind !== 'adjust';
export const activeLayer = (d: Doc) => d.layers.find((l) => l.id === d.activeId) ?? null;

export function replaceLayer(d: Doc, id: string, patch: Partial<Layer> | ((l: Layer) => Layer)): Doc {
  return { ...d, layers: d.layers.map((l) => (l.id === id ? (typeof patch === 'function' ? patch(l) : ({ ...l, ...patch } as Layer)) : l)) };
}

export function insertAbove(d: Doc, layer: Layer, aboveId = d.activeId): Doc {
  const at = d.layers.findIndex((l) => l.id === aboveId);
  const layers = [...d.layers];
  layers.splice(at < 0 ? layers.length : at + 1, 0, { ...layer, groupId: layer.groupId ?? d.layers[at]?.groupId });
  return { ...d, layers, activeId: layer.id };
}

export function uniqueName(d: Doc, stem: string) {
  const names = new Set(d.layers.map((l) => l.name));
  for (let i = d.layers.length + 1; ; i++) if (!names.has(`${stem} ${i}`)) return `${stem} ${i}`;
}

/** Grows a raster layer's canvas so it covers the whole document (needed before painting). */
export function coverDoc(d: Doc, l: PixelLayer): PixelLayer {
  const x0 = Math.min(0, l.x), y0 = Math.min(0, l.y);
  const x1 = Math.max(d.width, l.x + l.canvas.width), y1 = Math.max(d.height, l.y + l.canvas.height);
  if (x0 === l.x && y0 === l.y && x1 - x0 === l.canvas.width && y1 - y0 === l.canvas.height) return l;
  const c = makeCanvas(x1 - x0, y1 - y0);
  ctx2d(c).drawImage(l.canvas, l.x - x0, l.y - y0);
  return { ...l, canvas: c, x: x0, y: y0 };
}

/** Converts text and shape layers to pixels so pixel tools can edit them. */
export function rasterize(l: RasterLayer): PixelLayer {
  if (l.kind === 'pixel') return l.fill || l.smart ? { ...l, fill: undefined, smart: undefined } : l;
  const rest: Record<string, unknown> = { ...l };
  delete rest.text; delete rest.shape;
  return { ...rest, kind: 'pixel', canvas: cloneCanvas(l.canvas) } as PixelLayer;
}

/** Content bounds of a raster layer in document space (ignores fully transparent edges). */
export function contentBounds(l: RasterLayer) {
  const g = ctx2d(l.canvas);
  const { width: w, height: h } = l.canvas;
  const data = g.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 8) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  return { x: l.x + x0, y: l.y + y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Pixel data of a canvas. */
export function pixelsOf(c: HTMLCanvasElement) {
  return ctx2d(c).getImageData(0, 0, c.width, c.height);
}
export function canvasFromPixels(data: Uint8ClampedArray, w: number, h: number) {
  const c = makeCanvas(w, h);
  ctx2d(c).putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
  return c;
}

/** A mask canvas from coverage values (0..255), white with alpha = coverage. */
export function maskCanvas(cov: Uint8Array | Float32Array, w: number, h: number, scale255 = false) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 255;
    px[i * 4 + 3] = scale255 ? cov[i] * 255 : cov[i];
  }
  return canvasFromPixels(px, w, h);
}

export function revealAllMask(d: Doc): LayerMask {
  return { canvas: filledCanvas(d.width, d.height, '#fff'), x: 0, y: 0, enabled: true };
}

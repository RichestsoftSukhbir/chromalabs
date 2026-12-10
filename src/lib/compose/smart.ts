// Smart objects: rendering from the original pixels, transforms and smart filters.

import { runFilter, type FilterId } from './adjust';
import { canvasFromPixels, ctx2d, makeCanvas, pixelsOf, type Layer, type PixelLayer, type Smart } from './doc';

export const isSmart = (l: Layer | null | undefined): l is PixelLayer & { smart: Smart } => !!l && l.kind === 'pixel' && !!l.smart;

const toMatrix = (m: Smart['m']) => new DOMMatrix(m);
const fromMatrix = (m: DOMMatrix): Smart['m'] => [m.a, m.b, m.c, m.d, m.e, m.f];

/** Draws the source through its matrix, then applies the visible smart filters. */
export function renderSmart(s: Smart): { canvas: HTMLCanvasElement; x: number; y: number } {
  const m = toMatrix(s.m);
  const { width: w, height: h } = s.source;
  const pts = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
  const x0 = Math.floor(Math.min(...pts.map((p) => p.x))), y0 = Math.floor(Math.min(...pts.map((p) => p.y)));
  const x1 = Math.ceil(Math.max(...pts.map((p) => p.x))), y1 = Math.ceil(Math.max(...pts.map((p) => p.y)));
  let c = makeCanvas(Math.max(1, x1 - x0), Math.max(1, y1 - y0));
  const g = ctx2d(c);
  g.imageSmoothingQuality = 'high';
  g.setTransform(new DOMMatrix([1, 0, 0, 1, -x0, -y0]).multiply(m));
  g.drawImage(s.source, 0, 0);
  for (const f of s.filters) {
    if (!f.visible) continue;
    const px = pixelsOf(c);
    c = canvasFromPixels(runFilter(f.filter as FilterId, px.data, px.width, px.height, f.values, 7), px.width, px.height);
  }
  return { canvas: c, x: x0, y: y0 };
}

/** The same layer with a new smart setup, re-rendered. */
export function withSmart(l: PixelLayer, smart: Smart): PixelLayer {
  return { ...l, smart, ...renderSmart(smart) };
}

/** Applies an extra document-space transform (scale, rotate, move) to a smart object. */
export function transformSmart(l: PixelLayer & { smart: Smart }, extra: DOMMatrix): PixelLayer {
  return withSmart(l, { ...l.smart, m: fromMatrix(extra.multiply(toMatrix(l.smart.m))) });
}

/** Turns a pixel layer into a smart object that keeps today's pixels as the original. */
export function makeSmart(l: PixelLayer): PixelLayer {
  return { ...l, smart: { source: l.canvas, m: [1, 0, 0, 1, l.x, l.y], filters: [] } };
}

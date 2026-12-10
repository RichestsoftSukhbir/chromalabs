// Composites a document into any canvas region. The same code draws the screen
// view, exports, eyedropper samples and thumbnails, so what you see is what you get.

import { applyAdjustment, hexToRgb, type Adjustment } from './adjust';
import { compositeOp, ctx2d, makeCanvas, paintFill, type Doc, type FillSettings, type Layer, type RasterLayer } from './doc';

/** Document to target pixels: target = doc * zoom + (x, y). */
export type View = { zoom: number; x: number; y: number };

export type Overrides = {
  /** Replaces a raster layer's pixels while a tool or filter preview is running. */
  content?: { layerId: string; canvas: HTMLCanvasElement; x: number; y: number } | null;
  /** A live brush stroke, composited on top of its layer (or into its mask). */
  stroke?: { layerId: string; buffer: HTMLCanvasElement; x: number; y: number; opacity: number; erase: boolean; mask: boolean } | null;
  /** Free transform preview, a document-space matrix. */
  transform?: { layerId: string; m: DOMMatrix } | null;
  /** Live adjustment parameters. */
  adjust?: { layerId: string; adjust: Adjustment } | null;
  style?: { layerId: string; values: Pick<Layer, 'styles' | 'opacity' | 'blend' | 'fillOpacity'> } | null;
  /** Shows a layer's mask as greyscale instead of the image. */
  showMask?: string | null;
};

const pool: HTMLCanvasElement[] = [];
function temp(w: number, h: number, i: number) {
  let c = pool[i];
  if (!c) { c = makeCanvas(w, h); pool[i] = c; }
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = ctx2d(c);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.shadowColor = 'transparent'; g.filter = 'none';
  g.clearRect(0, 0, w, h);
  return c;
}

function setView(g: CanvasRenderingContext2D, v: View) {
  g.setTransform(v.zoom, 0, 0, v.zoom, v.x, v.y);
  g.imageSmoothingEnabled = v.zoom < 2;
  g.imageSmoothingQuality = 'high';
}

function rgba(hex: string, a: number) { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; }

/** Draws the layer mask (with any live stroke) into a canvas, returns it. */
function drawMask(l: Layer, v: View, w: number, h: number, ov: Overrides, slot: number): HTMLCanvasElement | null {
  const stroking = ov.stroke?.layerId === l.id && ov.stroke.mask;
  if (!l.mask || (!l.mask.enabled && !stroking)) return null;
  const m = temp(w, h, slot), g = ctx2d(m);
  setView(g, v);
  if (ov.transform?.layerId === l.id) g.transform(ov.transform.m.a, ov.transform.m.b, ov.transform.m.c, ov.transform.m.d, ov.transform.m.e, ov.transform.m.f);
  g.drawImage(l.mask.canvas, l.mask.x, l.mask.y);
  if (stroking && ov.stroke) {
    g.globalAlpha = ov.stroke.opacity;
    g.globalCompositeOperation = ov.stroke.erase ? 'destination-out' : 'source-over';
    g.drawImage(ov.stroke.buffer, ov.stroke.x, ov.stroke.y);
  }
  return m;
}

/** Layer pixels in target space with its mask applied. */
function drawRaster(l: RasterLayer, v: View, w: number, h: number, ov: Overrides, slot: number): HTMLCanvasElement {
  const t = temp(w, h, slot), g = ctx2d(t);
  setView(g, v);
  if (ov.transform?.layerId === l.id) g.transform(ov.transform.m.a, ov.transform.m.b, ov.transform.m.c, ov.transform.m.d, ov.transform.m.e, ov.transform.m.f);
  const content = ov.content?.layerId === l.id ? ov.content : null;
  g.drawImage(content ? content.canvas : l.canvas, content ? content.x : l.x, content ? content.y : l.y);
  const s = ov.stroke;
  if (s && s.layerId === l.id && !s.mask) {
    g.globalAlpha = s.opacity;
    g.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over';
    g.drawImage(s.buffer, s.x, s.y);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  const m = drawMask(l, v, w, h, ov, slot + 1);
  if (m) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(m, 0, 0);
    g.globalCompositeOperation = 'source-over';
  }
  return t;
}

function adjustInto(target: HTMLCanvasElement, l: Layer & { kind: 'adjust' }, v: View, ov: Overrides, slot: number, opacity: number) {
  const g = ctx2d(target);
  const { width: w, height: h } = target;
  const img = g.getImageData(0, 0, w, h);
  let weight: Uint8ClampedArray | undefined;
  const m = drawMask(l, v, w, h, ov, slot);
  if (m) {
    const md = ctx2d(m).getImageData(0, 0, w, h).data;
    weight = new Uint8ClampedArray(w * h);
    for (let i = 0; i < w * h; i++) weight[i] = md[i * 4 + 3];
  }
  const params = ov.adjust?.layerId === l.id ? ov.adjust.adjust : l.adjust;
  applyAdjustment(img.data, params, weight, opacity);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.putImageData(img, 0, 0);
}

function drawStyled(comp: CanvasRenderingContext2D, src: HTMLCanvasElement, l: RasterLayer, v: View, slot: number) {
  const st = l.styles;
  const op = l.opacity / 100;
  comp.setTransform(1, 0, 0, 1, 0, 0);
  const OFF = 100000;
  if (st.shadow && st.shadow.opacity > 0) {
    comp.save();
    comp.globalAlpha = op;
    comp.shadowColor = rgba(st.shadow.color, st.shadow.opacity / 100);
    comp.shadowBlur = st.shadow.size * v.zoom;
    const a = st.shadow.angle * Math.PI / 180;
    comp.shadowOffsetX = -Math.cos(a) * st.shadow.distance * v.zoom + OFF;
    comp.shadowOffsetY = Math.sin(a) * st.shadow.distance * v.zoom;
    comp.drawImage(src, -OFF, 0);
    comp.restore();
  }
  if (st.glow && st.glow.opacity > 0) {
    comp.save();
    comp.globalAlpha = op;
    comp.globalCompositeOperation = 'screen';
    comp.shadowColor = rgba(st.glow.color, st.glow.opacity / 100);
    comp.shadowBlur = st.glow.size * v.zoom;
    comp.shadowOffsetX = OFF;
    comp.drawImage(src, -OFF, 0);
    comp.restore();
  }
  if (st.stroke && st.stroke.size > 0 && st.stroke.opacity > 0) {
    const s = temp(src.width, src.height, slot), g = ctx2d(s);
    const r = st.stroke.size * v.zoom;
    const steps = Math.max(8, Math.min(48, Math.round(r * 2)));
    for (let ring = r; ring > 0; ring -= Math.max(1, r / 3)) {
      for (let i = 0; i < steps; i++) { const a = i / steps * Math.PI * 2; g.drawImage(src, Math.cos(a) * ring, Math.sin(a) * ring); }
    }
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = st.stroke.color; g.fillRect(0, 0, s.width, s.height);
    comp.save();
    comp.globalAlpha = op * st.stroke.opacity / 100;
    comp.globalCompositeOperation = compositeOp(l.blend);
    comp.drawImage(s, 0, 0);
    comp.restore();
  }
  comp.save();
  comp.globalAlpha = op * (l.fillOpacity ?? 100) / 100;
  comp.globalCompositeOperation = compositeOp(l.blend);
  comp.drawImage(src, 0, 0);
  comp.restore();

  function overlay(fill: FillSettings, opacity: number) {
    if (!opacity) return;
    const layer = temp(src.width, src.height, slot), g = ctx2d(layer);
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'source-in';
    paintFill(g, fill, l.x * v.zoom + v.x, l.y * v.zoom + v.y, l.canvas.width * v.zoom, l.canvas.height * v.zoom, v.zoom);
    comp.save();
    comp.globalAlpha = op * opacity / 100;
    comp.globalCompositeOperation = compositeOp(l.blend);
    comp.drawImage(layer, 0, 0);
    comp.restore();
  }
  function inner(color: string, opacity: number, size: number, angle = 0, distance = 0) {
    if (!opacity) return;
    const layer = temp(src.width, src.height, slot), g = ctx2d(layer);
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color; g.fillRect(0, 0, layer.width, layer.height);
    g.globalCompositeOperation = 'destination-out';
    const a = angle * Math.PI / 180;
    if (size) g.filter = `blur(${size * v.zoom}px)`;
    g.drawImage(src, -Math.cos(a) * distance * v.zoom, Math.sin(a) * distance * v.zoom);
    g.filter = 'none';
    comp.save(); comp.globalAlpha = op * opacity / 100;
    comp.drawImage(layer, 0, 0); comp.restore();
  }
  if (st.colorOverlay) overlay({ kind: 'solid', color: st.colorOverlay.color }, st.colorOverlay.opacity);
  if (st.gradientOverlay) overlay({ kind: 'gradient', ...st.gradientOverlay }, st.gradientOverlay.opacity);
  if (st.patternOverlay) overlay({ kind: 'pattern', ...st.patternOverlay }, st.patternOverlay.opacity);
  if (st.innerGlow) inner(st.innerGlow.color, st.innerGlow.opacity, st.innerGlow.size);
  if (st.innerShadow) inner(st.innerShadow.color, st.innerShadow.opacity, st.innerShadow.size, st.innerShadow.angle, st.innerShadow.distance);
  if (st.satin) {
    inner(st.satin.color, st.satin.opacity / 2, st.satin.size, st.satin.angle, st.satin.distance);
    inner(st.satin.color, st.satin.opacity / 2, st.satin.size, st.satin.angle + 180, st.satin.distance);
  }
  if (st.bevel) {
    const { size, angle, opacity, contour, texture } = st.bevel;
    inner('#16161a', opacity, size / 3, angle, size);
    inner('#ffffff', opacity, size / 3, angle + 180, size);
    if (contour > 0) inner('#ffffff', opacity * contour / 100, size / 5, angle + 180, size / 3);
    if (texture > 0) overlay({ kind: 'pattern', pattern: 'dots', color: '#ceced3', endColor: '#808087', size: 5 }, texture / 4);
  }
}

export function drawChecker(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cell = 8) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = '#ffffff'; g.fillRect(x, y, w, h);
  g.fillStyle = '#d6d6d6';
  for (let yy = Math.floor(y / cell) * cell; yy < y + h; yy += cell) for (let xx = Math.floor(x / cell) * cell; xx < x + w; xx += cell) {
    if (((xx / cell) + (yy / cell)) % 2 === 0) g.fillRect(xx, yy, cell, cell);
  }
  g.restore();
}

/** Composites `doc` into `out` (whole canvas) under view `v`. */
export function renderDoc(out: HTMLCanvasElement, doc: Doc, v: View, ov: Overrides = {}, opts: { checker?: boolean; background?: string } = {}) {
  const { width: w, height: h } = out;
  const comp = temp(w, h, 0), cg = ctx2d(comp);
  const hiddenGroups = new Set(doc.groups?.filter((group) => !group.visible).map((group) => group.id));
  const shown = (layer: Layer) => layer.visible && (!layer.groupId || !hiddenGroups.has(layer.groupId));
  const layers = doc.layers;
  for (let i = 0; i < layers.length; i++) {
    const base = layers[i];
    // a unit is a base layer and the clipping layers resting on it
    let j = i + 1;
    while (j < layers.length && layers[j].clip && layers[j].groupId === base.groupId) j++;
    const clipped = base.kind === 'adjust' ? [] : layers.slice(i + 1, j);
    if (base.kind === 'adjust') j = i + 1;
    i = j - 1;
    if (!shown(base)) continue;
    if (base.kind === 'adjust') { adjustInto(comp, base, v, ov, 1, base.opacity / 100); continue; }
    const group = drawRaster(base, v, w, h, ov, 1);
    const gg = ctx2d(group);
    // the base layer's shape, kept aside so each clipped layer can be confined to it
    let shape: HTMLCanvasElement | null = null;
    for (const c of clipped) {
      if (!shown(c)) continue;
      if (!shape) { shape = temp(w, h, 8); ctx2d(shape).drawImage(group, 0, 0); }
      if (c.kind === 'adjust') { adjustInto(group, c, v, ov, 3, c.opacity / 100); continue; }
      const layer = drawRaster(c, v, w, h, ov, 3);
      // confine to the base, then blend with the clipped layer's own mode and opacity
      const masked = temp(w, h, 9), mg = ctx2d(masked);
      mg.drawImage(layer, 0, 0);
      mg.globalCompositeOperation = 'destination-in';
      mg.drawImage(shape, 0, 0);
      gg.setTransform(1, 0, 0, 1, 0, 0);
      gg.globalAlpha = (c.opacity / 100) * ((c.fillOpacity ?? 100) / 100);
      gg.globalCompositeOperation = compositeOp(c.blend);
      gg.drawImage(masked, 0, 0);
      gg.globalAlpha = 1; gg.globalCompositeOperation = 'source-over';
    }
    const styled = ov.style?.layerId === base.id ? { ...base, ...ov.style.values } : base;
    drawStyled(cg, group, styled, v, 5);
  }
  if (ov.showMask) {
    const l = layers.find((x) => x.id === ov.showMask);
    if (l?.mask) {
      cg.setTransform(1, 0, 0, 1, 0, 0);
      cg.clearRect(0, 0, w, h);
      cg.fillStyle = '#000'; setView(cg, v); cg.fillRect(0, 0, doc.width, doc.height);
      const m = drawMask({ ...l, mask: { ...l.mask, enabled: true } } as Layer, v, w, h, ov, 1);
      if (m) { cg.setTransform(1, 0, 0, 1, 0, 0); cg.drawImage(m, 0, 0); }
    }
  }
  const g = ctx2d(out);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, w, h);
  const dx = v.x, dy = v.y, dw = doc.width * v.zoom, dh = doc.height * v.zoom;
  if (opts.background) { g.fillStyle = opts.background; g.fillRect(dx, dy, dw, dh); }
  else if (opts.checker) drawChecker(g, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
  g.drawImage(comp, 0, 0);
}

/** Full-resolution flattened copy of the document. */
export function flatten(doc: Doc, opts: { background?: string; scale?: number } = {}): HTMLCanvasElement {
  const k = opts.scale ?? 1;
  const c = makeCanvas(Math.max(1, Math.round(doc.width * k)), Math.max(1, Math.round(doc.height * k)));
  renderDoc(c, doc, { zoom: k, x: 0, y: 0 }, {}, { background: opts.background });
  return c;
}

/** Colour of the composite at a document point, averaged over a square of `size` pixels. */
export function sampleDoc(doc: Doc, x: number, y: number, size = 1): [number, number, number, number] {
  const c = makeCanvas(size, size);
  const half = Math.floor(size / 2);
  renderDoc(c, doc, { zoom: 1, x: -Math.floor(x) + half, y: -Math.floor(y) + half });
  const d = ctx2d(c).getImageData(0, 0, size, size).data;
  let r = 0, g = 0, b = 0, a = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; a += d[i + 3]; }
  const n = size * size;
  return [r / n, g / n, b / n, a / n];
}

export function thumbnail(doc: Doc, edge = 320): HTMLCanvasElement {
  const k = Math.min(1, edge / Math.max(doc.width, doc.height));
  const c = makeCanvas(Math.max(1, Math.round(doc.width * k)), Math.max(1, Math.round(doc.height * k)));
  renderDoc(c, doc, { zoom: k, x: 0, y: 0 }, {}, { checker: true });
  return c;
}

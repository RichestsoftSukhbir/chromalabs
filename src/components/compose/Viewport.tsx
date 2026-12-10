'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from '@/components/ui/Toast';
import { requirePro } from '@/components/ui/ProGate';
import { contentAwareSelection, setActive } from '@/lib/compose/actions';
import { aiObjectAt, aiRemove, aiSelectObject, objectKey, prepareAiSelect } from '@/lib/compose/ai-actions';
import { sendCursor, useCollab } from '@/lib/compose/collab';
import * as A from '@/lib/compose/actions';
import { tracePath } from '@/lib/compose/path';
import { activeLayer, cloneCanvas, coverDoc, ctx2d, isRaster, makeCanvas, rasterize, renderText, replaceLayer, shapeLayer, textLayer, insertAbove, DEFAULT_TEXT, type Doc, type Layer, type PixelLayer, type RasterLayer } from '@/lib/compose/doc';
import { clipToSelection, heal, PixelWork, stamp, StrokeBuffer, type PixelToolId } from '@/lib/compose/paint';
import { flatten, renderDoc, sampleDoc, type View } from '@/lib/compose/render';
import { combine, ellipseSel, feather as featherSel, outline, polySel, quickSelect, rectSel, selCanvas, wand, type Pt, type SelectMode } from '@/lib/compose/selection';
import { brushForTool, brushSettingsTools, useCompose, useComposePrefs, type ToolId } from '@/lib/compose/store';
import { useComposeUI, type Box } from '@/lib/compose/ui';
import { rgbToHex } from '@/lib/compose/adjust';

const S = () => useCompose.getState();
const UI = () => useComposeUI.getState();

/** Replaces the document as one history step whose "before" is `start`. */
function commitFrom(start: Doc, next: Doc, label: string) {
  useCompose.setState({ doc: start });
  S().commit(next, label);
}

const PAINT: ToolId[] = ['brush', 'pencil', 'eraser'];
const PIXEL: ToolId[] = ['blur', 'sharpen', 'smudge', 'dodge', 'burn', 'sponge'];
const CURSORS: Partial<Record<ToolId, string>> = { hand: 'grab', zoom: 'zoom-in', move: 'move', text: 'text', eyedropper: 'crosshair' };

type Drag =
  | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | { kind: 'move'; start: Doc; id: string; p0: Pt; x: number; y: number; mx: number; my: number }
  | { kind: 'marquee'; ellipse: boolean; p0: Pt; p1: Pt; mode: SelectMode; shift: boolean }
  | { kind: 'lasso'; pts: Pt[]; mode: SelectMode }
  | { kind: 'quick'; pts: Pt[]; mode: SelectMode }
  | { kind: 'paint'; start: Doc; layer: Layer; target: PixelLayer | null; mask: boolean; stroke: StrokeBuffer; erase: boolean; tool: ToolId; clone?: { canvas: HTMLCanvasElement; ox: number; oy: number } }
  | { kind: 'pixel'; start: Doc; layer: PixelLayer; work: PixelWork }
  | { kind: 'gradient'; p0: Pt; p1: Pt }
  | { kind: 'shape'; p0: Pt; p1: Pt; shift: boolean }
  | { kind: 'crop'; handle: string; p0: Pt; box0: Box }
  | { kind: 'xf'; handle: string; p0: Pt; m0: DOMMatrix }
  | { kind: 'brushAdjust'; sx: number; sy: number; size0: number; hard0: number; at: Pt; max?: number }
  | { kind: 'object'; p0: Pt; p1: Pt; mode: SelectMode; pts?: Pt[] }
  | { kind: 'pen'; index: number; handle: boolean }
  | { kind: 'guide'; axis: 'v' | 'h'; index: number };

const RULER = 20;
const BRUSHY = brushSettingsTools;

function traceTip(context: CanvasRenderingContext2D, point: Pt, radius: number, square: boolean) {
  context.beginPath();
  if (square) context.rect(point.x - radius, point.y - radius, radius * 2, radius * 2);
  else context.arc(point.x, point.y, radius, 0, Math.PI * 2);
}

const ASPECTS: Record<string, number | null> = { free: null, '1:1': 1, '4:5': 4 / 5, '3:2': 3 / 2, '4:3': 4 / 3, '16:9': 16 / 9, '9:16': 9 / 16 };

function modeFor(e: { shiftKey: boolean; altKey: boolean }, base: SelectMode): SelectMode {
  if (e.shiftKey && e.altKey) return 'intersect';
  if (e.shiftKey) return 'add';
  if (e.altKey) return 'subtract';
  return base;
}

const docPixels = new WeakMap<Doc, ImageData>();
function mergedPixels(d: Doc): ImageData {
  let hit = docPixels.get(d);
  if (!hit) { const c = flatten(d); hit = ctx2d(c).getImageData(0, 0, c.width, c.height); docPixels.set(d, hit); }
  return hit;
}
function layerPixels(d: Doc): ImageData {
  const l = activeLayer(d);
  const c = makeCanvas(d.width, d.height);
  if (l && isRaster(l)) ctx2d(c).drawImage(l.canvas, l.x, l.y);
  return ctx2d(c).getImageData(0, 0, d.width, d.height);
}

function boxCorners(b: Box, m: DOMMatrix) {
  return [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
}
const HANDLES: [string, number, number][] = [['nw', 0, 0], ['n', 0.5, 0], ['ne', 1, 0], ['e', 1, 0.5], ['se', 1, 1], ['s', 0.5, 1], ['sw', 0, 1], ['w', 0, 0.5]];

function drawRulers(g: CanvasRenderingContext2D, v: View, dpr: number, W: number, H: number) {
  const band = RULER * dpr;
  g.save();
  g.fillStyle = '#1b1c1e'; g.fillRect(0, 0, W, band); g.fillRect(0, 0, band, H);
  g.strokeStyle = 'rgba(234,240,247,0.35)'; g.fillStyle = 'rgba(234,240,247,0.6)'; g.lineWidth = 1;
  g.font = `${9 * dpr}px system-ui`;
  // a tick spacing that lands near 80 screen pixels
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
  const step = steps.find((s) => s * v.zoom >= 70 * dpr) ?? 5000;
  const x0 = Math.floor(-v.x / v.zoom / step) * step;
  for (let x = x0; x * v.zoom + v.x < W; x += step / 5) {
    const sx = Math.round(x * v.zoom + v.x) + 0.5, major = Math.abs(x % step) < 1e-6;
    g.beginPath(); g.moveTo(sx, band); g.lineTo(sx, band - (major ? band * 0.6 : band * 0.25)); g.stroke();
    if (major) g.fillText(String(Math.round(x)), sx + 3 * dpr, 10 * dpr);
  }
  const y0 = Math.floor(-v.y / v.zoom / step) * step;
  for (let y = y0; y * v.zoom + v.y < H; y += step / 5) {
    const sy = Math.round(y * v.zoom + v.y) + 0.5, major = Math.abs(y % step) < 1e-6;
    g.beginPath(); g.moveTo(band, sy); g.lineTo(band - (major ? band * 0.6 : band * 0.25), sy); g.stroke();
    if (major) { g.save(); g.translate(10 * dpr, sy + 3 * dpr); g.rotate(-Math.PI / 2); g.fillText(String(Math.round(y)), -30 * dpr, 0); g.restore(); }
  }
  g.fillStyle = '#131415'; g.fillRect(0, 0, band, band);
  g.restore();
}

export function ComposeViewport() {
  const doc = useCompose((s) => s.doc)!;
  const ov = useCompose((s) => s.ov);
  const tool = useCompose((s) => s.tool);
  const size = useCompose((s) => s.opts.size);
  const xf = useComposeUI((s) => s.xf);
  const crop = useComposeUI((s) => s.crop);
  const viewCmd = useComposeUI((s) => s.viewCmd);
  const wrap = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ zoom: 1, x: 0, y: 0 });
  // on-canvas type editing: which text layer, the document before the edit, and the editor element
  const editing = useRef<{ id: string; start: Doc; fresh: boolean } | null>(null);
  const textBox = useRef<HTMLTextAreaElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const dirty = useRef({ main: true, over: true });
  const drag = useRef<Drag | null>(null);
  const poly = useRef<Pt[]>([]);
  const pointer = useRef<Pt | null>(null);
  // AI object select: the image key the model has analysed, and the hover preview
  const ai = useRef<{ key: string | null; preparing: boolean; busy: boolean; next: Pt | null; hover: HTMLCanvasElement | null; hoverKey: string | null }>(
    { key: null, preparing: false, busy: false, next: null, hover: null, hoverKey: null });
  const cloneSrc = useRef<{ x: number; y: number; offset: Pt | null } | null>(null);
  const lastPaint = useRef<Pt | null>(null);
  const space = useRef(false);
  const fitted = useRef<string>('');
  const fitMode = useRef(true);
  const previousBox = useRef({ w: 0, h: 0 });

  const markMain = () => { dirty.current.main = true; dirty.current.over = true; };
  const markOver = () => { dirty.current.over = true; };

  // size tracking
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = (actual = false) => {
    const d = S().doc;
    if (!d || !box.w) return;
    const zoom = actual ? 1 : Math.max(0.01, Math.min(1, (box.w - 48) / d.width, (box.h - 48) / d.height));
    fitMode.current = !actual;
    view.current = { zoom, x: Math.round((box.w - d.width * zoom) / 2), y: Math.round((box.h - d.height * zoom) / 2) };
    UI().setZoom(view.current.zoom);
    markMain();
  };
  const zoomAt = (factor: number, cx = box.w / 2, cy = box.h / 2) => {
    const v = view.current;
    fitMode.current = false;
    const zoom = Math.min(32, Math.max(0.02, v.zoom * factor));
    view.current = { zoom, x: cx - (cx - v.x) * (zoom / v.zoom), y: cy - (cy - v.y) * (zoom / v.zoom) };
    UI().setZoom(zoom);
    markMain();
  };

  // fit when a document opens or changes size
  useEffect(() => {
    const key = `${doc.id}|${doc.width}|${doc.height}|${box.w > 0}`;
    const previous = previousBox.current;
    previousBox.current = box;
    if (fitted.current !== key && box.w) { fitted.current = key; fit(); }
    else if (previous.w && (previous.w !== box.w || previous.h !== box.h)) {
      if (fitMode.current) fit();
      else view.current = { ...view.current, x: view.current.x + (box.w - previous.w) / 2, y: view.current.y + (box.h - previous.h) / 2 };
    }
    markMain();
  });
  useEffect(() => { markMain(); }, [doc, ov, box, xf, crop]);
  // redraw the overlay when other people's pointers move
  useEffect(() => useCollab.subscribe((st, prev) => { if (st.peers !== prev.peers) markOver(); }), []);
  useEffect(() => useComposeUI.subscribe((s, p) => { if (s.path !== p.path || s.guides !== p.guides || s.rulers !== p.rulers || s.removeMask !== p.removeMask) markOver(); }), []);
  // painted remove areas belong to the remove tool and to this image
  const docId = useCompose((s) => s.doc?.id);
  useEffect(() => { if (tool !== 'remove') useComposeUI.getState().setRemoveMask(null); }, [tool]);
  useEffect(() => { useComposeUI.getState().setRemoveMask(null); }, [docId]);
  useEffect(() => useCompose.subscribe((s, p) => { if (s.opts !== p.opts) markOver(); }), []);
  useEffect(() => {
    if (!viewCmd) return;
    if (viewCmd.kind === 'fit') fit(); else if (viewCmd.kind === 'actual') fit(true);
    else if (viewCmd.kind === 'center') {
      fitMode.current = false;
      const zoom = viewCmd.zoom ?? view.current.zoom;
      view.current = { zoom, x: box.w / 2 - viewCmd.x * zoom, y: box.h / 2 - viewCmd.y * zoom };
      UI().setZoom(zoom); markMain();
    }
    else zoomAt(viewCmd.kind === 'in' ? 1.25 : 0.8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewCmd]);
  // crop tool starts with the whole frame
  useEffect(() => {
    if (tool === 'crop' && !UI().crop) UI().setCrop({ x: 0, y: 0, w: doc.width, h: doc.height });
    if (tool !== 'crop' && UI().crop) UI().setCrop(null);
    poly.current = [];
    markOver();
  }, [tool, doc.width, doc.height]);

  // render loop
  useEffect(() => {
    let raf = 0, last = 0;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const d = S().doc, m = main.current, o = over.current;
      if (!d || !m || !o) return;
      const dpr = window.devicePixelRatio || 1;
      const W = Math.round(box.w * dpr), H = Math.round(box.h * dpr);
      if (!W || !H) return;
      if (m.width !== W || m.height !== H) { m.width = W; m.height = H; o.width = W; o.height = H; markMain(); }
      const v = view.current;
      const dv: View = { zoom: v.zoom * dpr, x: v.x * dpr, y: v.y * dpr };
      if (dirty.current.main) {
        dirty.current.main = false;
        renderDoc(m, d, dv, S().ov, { checker: true });
        const r = { x: -v.x / v.zoom, y: -v.y / v.zoom, w: box.w / v.zoom, h: box.h / v.zoom };
        const old = UI().viewRect;
        if (!old || Math.abs(old.x - r.x) + Math.abs(old.y - r.y) + Math.abs(old.w - r.w) > 0.5) useComposeUI.setState({ viewRect: r });
      }
      if (editing.current) placeText();
      const ants = !!d.selection && !motion.matches && t - last > 110;
      if (dirty.current.over || ants) {
        if (ants) last = t;
        dirty.current.over = false;
        drawOverlay(o, d, dv, dpr, motion.matches ? 0 : t);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box]);

  function drawOverlay(o: HTMLCanvasElement, d: Doc, v: View, dpr: number, t: number) {
    const g = ctx2d(o);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, o.width, o.height);
    const toS = (p: Pt) => ({ x: p.x * v.zoom + v.x, y: p.y * v.zoom + v.y });
    g.lineWidth = dpr;
    // document edge
    g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.strokeRect(Math.round(v.x) - 0.5, Math.round(v.y) - 0.5, Math.round(d.width * v.zoom) + 1, Math.round(d.height * v.zoom) + 1);
    // AI object select hover preview
    if (S().tool === 'ai-select' && ai.current.hover && ai.current.hoverKey === objectKey(d)) {
      g.imageSmoothingEnabled = true;
      g.drawImage(ai.current.hover, v.x, v.y, d.width * v.zoom, d.height * v.zoom);
    }
    // other people's pointers in a shared session
    for (const peer of Object.values(useCollab.getState().peers)) {
      if (peer.x === undefined || peer.y === undefined) continue;
      const s = toS({ x: peer.x, y: peer.y });
      g.save();
      g.translate(s.x, s.y); g.scale(dpr, dpr);
      g.fillStyle = peer.color; g.strokeStyle = '#000a'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 16); g.lineTo(4.5, 12); g.lineTo(8, 19); g.lineTo(10.5, 18); g.lineTo(7, 11); g.lineTo(12.5, 11); g.closePath();
      g.fill(); g.stroke();
      g.font = '600 11px system-ui, sans-serif';
      const tw = g.measureText(peer.name).width;
      g.beginPath(); g.roundRect(12, 18, tw + 12, 18, 9); g.fill();
      g.fillStyle = '#0b0c0e'; g.fillText(peer.name, 18, 31);
      g.restore();
    }
    const dash = 6 * dpr, gap = 4 * dpr, period = dash + gap;
    const phase = (t / 80 * dpr) % period;
    const strokeSelectionDash = () => {
      g.lineWidth = 2 * dpr;
      g.strokeStyle = '#5aabff';
      g.stroke();
    };
    // Keep the dash pattern continuous across the short selection boundary segments.
    if (d.selection) {
      const segs = outline(d.selection);
      // only the moving blue dashes, with clear gaps between them
      g.beginPath();
      for (let i = 0; i < segs.length; i += 4) {
        const vertical = segs[i] === segs[i + 2];
        const start = segs[i + Number(vertical)] * v.zoom;
        const end = segs[i + 2 + Number(vertical)] * v.zoom;
        const fixed = segs[i + Number(!vertical)] * v.zoom;
        for (let mark = Math.floor((start + phase) / period) * period - phase; mark < end; mark += period) {
          const a = Math.max(mark, start), b = Math.min(mark + dash, end);
          if (b <= a) continue;
          g.moveTo((vertical ? fixed : a) + v.x, (vertical ? a : fixed) + v.y);
          g.lineTo((vertical ? fixed : b) + v.x, (vertical ? b : fixed) + v.y);
        }
      }
      strokeSelectionDash();
      g.lineWidth = dpr;
    }
    // areas waiting for AI remove
    const rm = UI().removeMask;
    if (rm) {
      g.save(); g.globalAlpha = 0.5; g.imageSmoothingEnabled = v.zoom < 1;
      g.drawImage(rm, v.x, v.y, rm.width * v.zoom, rm.height * v.zoom);
      g.restore();
    }
    const dr = drag.current;
    const strokePreview = () => {
      g.save();
      g.setLineDash([dash, gap]);
      g.lineDashOffset = phase;
      strokeSelectionDash();
      g.restore();
    };
    if (dr?.kind === 'marquee' || dr?.kind === 'shape') {
      const r = normBox(dr.p0, dr.p1, dr.shift);
      const a = toS({ x: r.x, y: r.y });
      g.beginPath();
      const tool = S().tool;
      if ((dr.kind === 'marquee' && dr.ellipse) || (dr.kind === 'shape' && (tool === 'ellipse' || tool === 'polygon' || tool === 'star'))) g.ellipse(a.x + r.w * v.zoom / 2, a.y + r.h * v.zoom / 2, r.w * v.zoom / 2, r.h * v.zoom / 2, 0, 0, Math.PI * 2);
      else if (dr.kind === 'shape' && tool === 'line') { const p = toS(dr.p0), q = toS(dr.p1); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); }
      else g.rect(a.x, a.y, r.w * v.zoom, r.h * v.zoom);
      strokePreview();
    }
    if (dr?.kind === 'lasso' || dr?.kind === 'quick') {
      g.beginPath();
      dr.pts.forEach((p, i) => { const s = toS(p); if (i) g.lineTo(s.x, s.y); else g.moveTo(s.x, s.y); });
      strokePreview();
    }
    if (poly.current.length) {
      g.beginPath();
      poly.current.forEach((p, i) => { const s = toS(p); if (i) g.lineTo(s.x, s.y); else g.moveTo(s.x, s.y); });
      if (pointer.current) { const s = toS(pointer.current); g.lineTo(s.x, s.y); }
      strokePreview();
    }
    if (dr?.kind === 'gradient') {
      const p = toS(dr.p0), q = toS(dr.p1);
      g.setLineDash([]);
      g.strokeStyle = '#fff';
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
      for (const s of [p, q]) { g.beginPath(); g.arc(s.x, s.y, 4 * dpr, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); }
    }
    g.setLineDash([]);
    // crop
    const c = UI().crop;
    if (c && S().tool === 'crop') {
      const a = toS({ x: c.x, y: c.y }), w = c.w * v.zoom, h = c.h * v.zoom;
      g.fillStyle = 'rgba(12,12,13,0.62)';
      g.beginPath(); g.rect(0, 0, o.width, o.height); g.rect(a.x, a.y, w, h); g.fill('evenodd');
      g.strokeStyle = '#fff'; g.strokeRect(a.x, a.y, w, h);
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      for (const k of [1 / 3, 2 / 3]) { g.beginPath(); g.moveTo(a.x + w * k, a.y); g.lineTo(a.x + w * k, a.y + h); g.moveTo(a.x, a.y + h * k); g.lineTo(a.x + w, a.y + h * k); g.stroke(); }
      for (const [, hx, hy] of HANDLES) { g.fillStyle = '#fff'; g.fillRect(a.x + w * hx - 4 * dpr, a.y + h * hy - 4 * dpr, 8 * dpr, 8 * dpr); }
    }
    // free transform
    const x = UI().xf;
    if (x) {
      const pts = boxCorners(x.box, x.m).map(toS);
      g.strokeStyle = '#9dc4f1';
      g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.stroke();
      for (const [, hx, hy] of HANDLES) {
        const p = toS(new DOMPoint(x.box.x + x.box.w * hx, x.box.y + x.box.h * hy).matrixTransform(x.m));
        g.fillStyle = '#fff'; g.strokeStyle = '#3a6fa8';
        g.fillRect(p.x - 4 * dpr, p.y - 4 * dpr, 8 * dpr, 8 * dpr); g.strokeRect(p.x - 4 * dpr, p.y - 4 * dpr, 8 * dpr, 8 * dpr);
      }
    }
    // clone source marker
    const tl = S().tool;
    if ((tl === 'clone' || tl === 'heal') && cloneSrc.current && pointer.current) {
      const off = cloneSrc.current.offset;
      const s = toS(off ? { x: pointer.current.x + off.x, y: pointer.current.y + off.y } : cloneSrc.current);
      g.strokeStyle = '#fff';
      g.beginPath(); g.moveTo(s.x - 8 * dpr, s.y); g.lineTo(s.x + 8 * dpr, s.y); g.moveTo(s.x, s.y - 8 * dpr); g.lineTo(s.x, s.y + 8 * dpr); g.stroke();
    }
    // pen path
    const path = UI().path;
    if (path && path.pts.length) {
      g.strokeStyle = '#4ea1ff'; g.lineWidth = 1.5 * dpr;
      g.beginPath(); tracePath(g, path, (x, y) => [x * v.zoom + v.x, y * v.zoom + v.y]);
      g.stroke();
      // rubber band: the segment the next click would make, bent by the last anchor's handle
      if (!path.closed && pointer.current && S().tool === 'pen' && dr?.kind !== 'pen') {
        const last = path.pts[path.pts.length - 1], first = path.pts[0];
        const closing = path.pts.length > 2 && Math.hypot(first.x - pointer.current.x, first.y - pointer.current.y) < 7 / v.zoom;
        const end = closing ? first : pointer.current;
        const a = toS(last), c1 = toS(last.hout ?? last), c2 = toS(closing ? first.hin ?? first : end), b = toS(end);
        g.strokeStyle = 'rgba(78,161,255,0.75)'; g.lineWidth = dpr;
        g.beginPath(); g.moveTo(a.x, a.y); g.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y); g.stroke();
        if (closing) { g.beginPath(); g.arc(b.x, b.y, 7 * dpr, 0, Math.PI * 2); g.stroke(); }
        g.lineWidth = 1.5 * dpr;
      }
      for (const a of path.pts) {
        const s = toS(a);
        g.strokeStyle = 'rgba(78,161,255,0.7)';
        for (const hd of [a.hin, a.hout]) if (hd) { const q = toS(hd); g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(q.x, q.y); g.stroke(); g.fillStyle = '#4ea1ff'; g.beginPath(); g.arc(q.x, q.y, 3 * dpr, 0, Math.PI * 2); g.fill(); }
        g.fillStyle = '#fff'; g.strokeStyle = '#4ea1ff';
        g.fillRect(s.x - 3.5 * dpr, s.y - 3.5 * dpr, 7 * dpr, 7 * dpr); g.strokeRect(s.x - 3.5 * dpr, s.y - 3.5 * dpr, 7 * dpr, 7 * dpr);
      }
    }
    // object selection box
    if (dr?.kind === 'object') {
      g.setLineDash([5 * dpr, 4 * dpr]); g.strokeStyle = '#4ea1ff';
      if (dr.pts) {
        g.beginPath();
        dr.pts.forEach((q, i) => { const s = toS(q); if (i) g.lineTo(s.x, s.y); else g.moveTo(s.x, s.y); });
        g.closePath(); g.fillStyle = 'rgba(78,161,255,0.08)'; g.fill(); g.stroke();
      } else {
        const r = normBox(dr.p0, dr.p1, false), a = toS({ x: r.x, y: r.y });
        g.strokeRect(a.x, a.y, r.w * v.zoom, r.h * v.zoom);
      }
      g.setLineDash([]);
    }
    // guides
    const guides = UI().guides;
    g.strokeStyle = 'rgba(0,220,255,0.85)'; g.lineWidth = dpr;
    for (const gx of guides.v) { const s = toS({ x: gx, y: 0 }); g.beginPath(); g.moveTo(s.x, 0); g.lineTo(s.x, o.height); g.stroke(); }
    for (const gy of guides.h) { const s = toS({ x: 0, y: gy }); g.beginPath(); g.moveTo(0, s.y); g.lineTo(o.width, s.y); g.stroke(); }
    // rulers
    if (UI().rulers) drawRulers(g, v, dpr, o.width, o.height);
    // brush size and hardness while Alt + right-dragging
    if (dr?.kind === 'brushAdjust') {
      const s = toS(dr.at), brush = brushForTool(tl, S().opts), r = brush.size / 2 * v.zoom;
      g.save();
      g.globalAlpha = .65;
      g.drawImage(stamp(128, brush.hardness, '#80bbff', tl === 'pencil', brush.tip), s.x - r, s.y - r, r * 2, r * 2);
      g.globalAlpha = 1;
      g.strokeStyle = '#fff';
      traceTip(g, s, r, brush.tip === 'square');
      g.stroke();
      g.font = `${12 * dpr}px system-ui`;
      const text = `${brush.size} px · ${brush.hardness}% hardness`;
      const w = g.measureText(text).width, x = Math.max(8 * dpr, Math.min(s.x + r + 8 * dpr, o.width - w - 24 * dpr));
      const y = Math.max(25 * dpr, Math.min(s.y, o.height - 8 * dpr));
      g.fillStyle = '#18202a'; g.fillRect(x, y - 18 * dpr, w + 14 * dpr, 24 * dpr);
      g.fillStyle = '#fff'; g.fillText(text, x + 7 * dpr, y - 2 * dpr);
      g.restore();
      return;
    }
    // brush outline
    if (pointer.current && BRUSHY.includes(tl) && !space.current) {
      const brush = brushForTool(tl, S().opts), s = toS(pointer.current), r = Math.max(1, brush.size / 2 * v.zoom);
      const square = brush.tip === 'square';
      g.strokeStyle = 'rgba(0,0,0,0.7)'; traceTip(g, s, r + dpr, square); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.9)'; traceTip(g, s, r, square); g.stroke();
      const core = r * brush.hardness / 100;
      if (!dr && core > 3 * dpr && r - core > 3 * dpr) {
        g.setLineDash([3 * dpr, 3 * dpr]);
        traceTip(g, s, core, square);
        g.stroke();
        g.setLineDash([]);
      }
    }
  }

  function normBox(a: Pt, b: Pt, square: boolean): Box {
    let w = b.x - a.x, h = b.y - a.y;
    if (square) { const s = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * s; h = Math.sign(h || 1) * s; }
    return { x: Math.min(a.x, a.x + w), y: Math.min(a.y, a.y + h), w: Math.abs(w), h: Math.abs(h) };
  }

  const toDoc = (e: { clientX: number; clientY: number }): Pt => {
    const r = over.current!.getBoundingClientRect(), v = view.current;
    return { x: (e.clientX - r.left - v.x) / v.zoom, y: (e.clientY - r.top - v.y) / v.zoom };
  };
  const screenOf = (e: { clientX: number; clientY: number }) => { const r = over.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const toScreen = (p: Pt) => ({ x: p.x * view.current.zoom + view.current.x, y: p.y * view.current.zoom + view.current.y });

  // wheel: pan, ctrl or alt zooms
  useEffect(() => {
    const el = over.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey || e.altKey) zoomAt(Math.exp(-e.deltaY * 0.0022), e.clientX - r.left, e.clientY - r.top);
      else { fitMode.current = false; view.current = { ...view.current, x: view.current.x - e.deltaX, y: view.current.y - e.deltaY }; markMain(); }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  // space for temporary hand
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.code === 'Space' && !(e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) { space.current = true; if (over.current) over.current.style.cursor = 'grab'; e.preventDefault(); } };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') { space.current = false; if (over.current) over.current.style.cursor = cursorFor(S().tool); } };
    const enter = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable], dialog, [data-app-modal]')) return;
      if (e.key === 'Enter' && poly.current.length >= 3) { finishPoly(e); e.preventDefault(); }
      if (e.key === 'Escape' && poly.current.length) { poly.current = []; markOver(); }
      if (e.key === 'Backspace' && poly.current.length) { poly.current.pop(); markOver(); e.preventDefault(); }
    };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('keydown', enter);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('keydown', enter); };
  });

  const cursorFor = (t: ToolId) => CURSORS[t] ?? (BRUSHY.includes(t) ? 'none' : t === 'pen' ? 'default' : 'crosshair');

  function finishPoly(e: { shiftKey: boolean; altKey: boolean }) {
    const d = S().doc!;
    const pts = poly.current;
    poly.current = [];
    if (pts.length < 3) return;
    let sel = polySel(d.width, d.height, pts);
    if (S().opts.feather) sel = featherSel(sel, S().opts.feather);
    S().commit({ ...d, selection: combine(d.selection, sel, modeFor(e, S().opts.selectMode)) }, 'Polygonal lasso');
    markOver();
  }

  /** Target for brush-type tools: a layer (rasterized, covering the document) or its mask. */
  function paintTarget(d: Doc): { layer: Layer; target: PixelLayer | null; mask: boolean } | null {
    const l = activeLayer(d);
    if (!l) { toast('Choose a layer first.'); return null; }
    const maskMode = (S().maskEdit || l.kind === 'adjust') && !!l.mask;
    if (maskMode) return { layer: l, target: null, mask: true };
    if (l.kind === 'adjust') { toast('Adjustment layers have no pixels. Add a mask to paint where the adjustment applies.'); return null; }
    if (l.locked) { toast(`${l.name} is locked.`); return null; }
    if (l.kind === 'pixel' && l.smart) { toast(`${l.name} is a smart object. Paint on a new layer above it, or rasterize it first (Layer > Rasterize).`); return null; }
    return { layer: l, target: coverDoc(d, rasterize(l as RasterLayer)), mask: false };
  }

  /** Puts a caret on the canvas over a text layer. A new layer starts with its placeholder selected. */
  function startText(id: string, fresh = false) {
    const d = S().doc;
    if (!d) return;
    editing.current = { id, start: d, fresh };
    setEditingId(id);
    requestAnimationFrame(() => { const t = textBox.current; if (!t) return; t.focus(); if (fresh) t.select(); else t.setSelectionRange(t.value.length, t.value.length); placeText(); });
  }
  /** Ends typing: one history step for the whole edit; empty text removes the layer. */
  function finishText() {
    const ed = editing.current;
    editing.current = null;
    setEditingId(null);
    const d = S().doc;
    if (!ed || !d) return;
    const l = d.layers.find((x) => x.id === ed.id);
    if (l?.kind === 'text' && !l.text.content.trim()) {
      useCompose.setState({ doc: ed.start });
      if (!ed.fresh) A.deleteLayer(l.id);
      else S().undo();
      return;
    }
    if (d !== ed.start) { useCompose.setState({ doc: ed.start }); S().commit(d, 'Edit text'); }
  }
  function typeText(content: string) {
    const ed = editing.current, d = S().doc;
    if (!ed || !d) return;
    const l = d.layers.find((x) => x.id === ed.id);
    if (l?.kind !== 'text') return;
    const text = { ...l.text, content };
    S().patch(replaceLayer(d, l.id, { text, canvas: renderText(text), name: content.split('\n')[0].slice(0, 40) || 'Text' } as Partial<Layer>));
  }
  /** Keeps the editor over its layer as the view pans and zooms. */
  function placeText() {
    const t = textBox.current, ed = editing.current, d = S().doc;
    if (!t || !ed || !d) return;
    const l = d.layers.find((x) => x.id === ed.id);
    if (l?.kind !== 'text') return;
    const v = view.current, z = v.zoom, tx = l.text;
    const pad = Math.ceil(tx.size * 0.3);
    t.style.left = `${l.x * z + v.x}px`; t.style.top = `${l.y * z + v.y}px`;
    t.style.width = `${Math.max(l.canvas.width * z, tx.size * z * 2) + 4}px`; t.style.height = `${l.canvas.height * z + 2}px`;
    t.style.font = `${tx.italic ? 'italic ' : ''}${tx.weight} ${tx.size * z}px "${tx.font}", system-ui, sans-serif`;
    t.style.lineHeight = `${tx.size * tx.leading * z}px`;
    t.style.letterSpacing = `${(tx.tracking * tx.size / 1000) * z}px`;
    t.style.padding = `${(pad / 2) * z}px ${pad * z}px 0`;
    t.style.textAlign = tx.align;
    t.style.caretColor = tx.color.toLowerCase() === '#ffffff' || tx.color.toLowerCase() === '#fff' ? '#5aabff' : tx.color;
  }

  function onDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const d = S().doc;
    if (!d) return;
    const p = toDoc(e);
    const t = S().tool, o = S().opts;
    const sp = screenOf(e);
    // Alt + right-drag (or Ctrl + Alt + drag) resizes and softens brushes, as in Photoshop
    if (BRUSHY.includes(t) && e.altKey && (e.button === 2 || (e.button === 0 && (e.ctrlKey || e.metaKey)))) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { kind: 'brushAdjust', sx: e.clientX, sy: e.clientY, size0: o.size, hard0: o.hardness, at: p,
        max: S().tool === 'spot-heal' ? 160 : ['blur', 'sharpen', 'smudge', 'dodge', 'burn', 'sponge', 'quick-select'].includes(S().tool) ? 1000 : 5000 };
      markOver();
      return;
    }
    if (e.button === 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    // rulers: drag out a guide
    if (UI().rulers && (sp.x < RULER || sp.y < RULER) && e.button === 0) {
      const axis = sp.x < RULER ? 'v' : 'h';
      const gd = UI().guides;
      const next = axis === 'v' ? { ...gd, v: [...gd.v, p.x] } : { ...gd, h: [...gd.h, p.y] };
      UI().setGuides(next);
      drag.current = { kind: 'guide', axis, index: (axis === 'v' ? next.v : next.h).length - 1 };
      return;
    }
    // grab an existing guide with the move tool
    if (t === 'move') {
      const gd = UI().guides, tol = 4 / view.current.zoom;
      const vi = gd.v.findIndex((x) => Math.abs(x - p.x) < tol), hi = gd.h.findIndex((y) => Math.abs(y - p.y) < tol);
      if (vi >= 0) { drag.current = { kind: 'guide', axis: 'v', index: vi }; return; }
      if (hi >= 0) { drag.current = { kind: 'guide', axis: 'h', index: hi }; return; }
    }
    if (e.button === 1 || space.current || t === 'hand') {
      drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: view.current.x, vy: view.current.y };
      return;
    }
    if (e.button !== 0) return;

    // free transform owns the pointer while active
    const x = UI().xf;
    if (x) {
      const s = { x: e.clientX - over.current!.getBoundingClientRect().left, y: e.clientY - over.current!.getBoundingClientRect().top };
      let handle = 'move';
      for (const [id, hx, hy] of HANDLES) {
        const q = toScreen(new DOMPoint(x.box.x + x.box.w * hx, x.box.y + x.box.h * hy).matrixTransform(x.m));
        if (Math.hypot(q.x - s.x, q.y - s.y) < 10) { handle = id; break; }
      }
      if (handle === 'move') {
        const inv = x.m.inverse(), lp = new DOMPoint(p.x, p.y).matrixTransform(inv);
        const inside = lp.x >= x.box.x && lp.x <= x.box.x + x.box.w && lp.y >= x.box.y && lp.y <= x.box.y + x.box.h;
        if (!inside) handle = 'rotate';
      }
      drag.current = { kind: 'xf', handle, p0: p, m0: x.m };
      return;
    }

    switch (t) {
      case 'zoom': zoomAt(e.altKey ? 0.8 : 1.25, e.clientX - over.current!.getBoundingClientRect().left, e.clientY - over.current!.getBoundingClientRect().top); return;
      case 'move': {
        let l = activeLayer(d);
        if (o.autoSelect || e.ctrlKey || e.metaKey) {
          const hit = [...d.layers].reverse().find((c) => c.visible && isRaster(c) && alphaAt(c, p) > 10);
          if (hit) { setActive(hit.id); l = hit; }
        }
        if (!l) return;
        if (l.locked) { toast(`${l.name} is locked.`); return; }
        drag.current = { kind: 'move', start: S().doc!, id: l.id, p0: p, x: isRaster(l) ? l.x : 0, y: isRaster(l) ? l.y : 0, mx: l.mask?.x ?? 0, my: l.mask?.y ?? 0 };
        return;
      }
      case 'marquee': case 'ellipse-marquee':
        drag.current = { kind: 'marquee', ellipse: t === 'ellipse-marquee', p0: p, p1: p, mode: modeFor(e, o.selectMode), shift: false };
        return;
      case 'lasso': drag.current = { kind: 'lasso', pts: [p], mode: modeFor(e, o.selectMode) }; return;
      case 'object-select': drag.current = { kind: 'object', p0: p, p1: p, mode: modeFor(e, o.selectMode), pts: o.objectMode === 'rect' ? undefined : [p] }; return;
      case 'ai-select': {
        const key = ai.current.key;
        ai.current.hover = null; markOver();
        if (key !== objectKey(d)) { hoverAi(p); return; }
        void aiSelectObject(key, [{ x: p.x, y: p.y, label: 1 }], modeFor(e, o.selectMode));
        return;
      }
      case 'magic-eraser': A.magicErase(p.x, p.y); return;
      case 'red-eye': A.redEye(p.x, p.y, Math.max(4, o.size / 2)); return;
      case 'pen': {
        const path = UI().path;
        const tol = 7 / view.current.zoom;
        if (path && !path.closed) {
          const hit = path.pts.findIndex((a) => Math.hypot(a.x - p.x, a.y - p.y) < tol);
          if (hit === 0 && path.pts.length > 2) { UI().setPath({ ...path, closed: true }); drag.current = { kind: 'pen', index: 0, handle: true }; return; }
          if (hit > 0) { drag.current = { kind: 'pen', index: hit, handle: false }; return; }
        } else if (path?.closed) {
          const hit = path.pts.findIndex((a) => Math.hypot(a.x - p.x, a.y - p.y) < tol);
          if (hit >= 0) { drag.current = { kind: 'pen', index: hit, handle: false }; return; }
        }
        const base = path && !path.closed ? path : { pts: [], closed: false };
        const next = { ...base, pts: [...base.pts, { x: p.x, y: p.y, hin: null, hout: null }] };
        UI().setPath(next);
        drag.current = { kind: 'pen', index: next.pts.length - 1, handle: true };
        return;
      }
      case 'polygon-lasso': {
        const first = poly.current[0];
        if (first && poly.current.length >= 3) {
          const a = toScreen(first), b = toScreen(p);
          if (Math.hypot(a.x - b.x, a.y - b.y) < 9 || e.detail >= 2) { finishPoly(e); return; }
        }
        poly.current.push(p); markOver();
        return;
      }
      case 'quick-select': drag.current = { kind: 'quick', pts: [p], mode: e.altKey ? 'subtract' : d.selection ? 'add' : 'new' }; return;
      case 'wand': {
        const px = o.sampleAll ? mergedPixels(d) : layerPixels(d);
        const sel = wand(px.data, d.width, d.height, Math.floor(p.x), Math.floor(p.y), o.tolerance, o.contiguous);
        const soft = o.feather ? featherSel(sel, o.feather) : sel;
        S().commit({ ...d, selection: combine(d.selection, soft, modeFor(e, o.selectMode)) }, 'Magic wand');
        return;
      }
      case 'eyedropper': {
        const [r, g, b] = sampleDoc(d, p.x, p.y, o.sampleSize);
        const hex = rgbToHex(r, g, b);
        if (e.altKey) S().setColors(S().fg, hex); else S().setColors(hex, S().bg);
        return;
      }
      case 'crop': {
        const c = UI().crop ?? { x: 0, y: 0, w: d.width, h: d.height };
        const s = toScreen(p);
        let handle = '';
        for (const [id, hx, hy] of HANDLES) {
          const q = toScreen({ x: c.x + c.w * hx, y: c.y + c.h * hy });
          if (Math.hypot(q.x - s.x, q.y - s.y) < 11) { handle = id; break; }
        }
        if (!handle) handle = p.x > c.x && p.x < c.x + c.w && p.y > c.y && p.y < c.y + c.h ? 'move' : 'new';
        if (e.detail >= 2 && handle === 'move') { applyCrop(); return; }
        drag.current = { kind: 'crop', handle, p0: p, box0: handle === 'new' ? { x: p.x, y: p.y, w: 0, h: 0 } : c };
        return;
      }
      case 'gradient': {
        const tg = paintTarget(d);
        if (!tg || tg.mask && !tg.layer.mask) return;
        drag.current = { kind: 'gradient', p0: p, p1: p };
        return;
      }
      case 'bucket': { bucket(d, p); return; }
      case 'text': {
        const hit = [...d.layers].reverse().find((l) => l.kind === 'text' && l.visible && p.x >= l.x && p.y >= l.y && p.x <= l.x + l.canvas.width && p.y <= l.y + l.canvas.height);
        useComposePrefs.getState().revealPanel('properties');
        if (editing.current) { finishText(); return; }
        if (hit) { setActive(hit.id); startText(hit.id); return; }
        const layer = textLayer({ ...DEFAULT_TEXT, font: o.font, size: o.fontSize, color: S().fg }, Math.round(p.x), Math.round(p.y - o.fontSize * 0.3));
        S().commit(insertAbove(d, layer), 'New text layer');
        startText(layer.id, true);
        return;
      }
      case 'rect': case 'ellipse': case 'line': case 'polygon': case 'star': drag.current = { kind: 'shape', p0: p, p1: p, shift: e.shiftKey }; return;
    }

    if (t === 'clone' || t === 'heal') {
      if (e.altKey) { cloneSrc.current = { x: p.x, y: p.y, offset: null }; toast('Source set. Paint to copy from it.'); markOver(); return; }
      if (!cloneSrc.current) { toast('Alt-click (Option-click) to set the source first.'); return; }
    }
    if (t === 'remove' || t === 'spot-heal') {
      if (t === 'spot-heal' && o.size > 160) { toast('Spot healing works up to 160 px. Use the Remove tool (Pro) for larger areas.'); return; }
    }
    if (PIXEL.includes(t)) {
      const tg = paintTarget(d);
      if (!tg?.target) { if (tg?.mask) toast('This tool edits pixels, not masks.'); return; }
      const start = S().doc!;
      const work = new PixelWork(tg.target.canvas, tg.target.x, tg.target.y, { size: o.size, hardness: o.hardness, opacity: o.opacity, flow: o.flow }, t as PixelToolId, { range: o.range, saturate: o.saturate, sel: d.selection });
      drag.current = { kind: 'pixel', start, layer: tg.target, work };
      work.to(p.x, p.y);
      S().setOv({ content: { layerId: tg.target.id, canvas: work.canvas, x: tg.target.x, y: tg.target.y } });
      return;
    }
    if ([...PAINT, 'clone', 'heal', 'remove', 'spot-heal'].includes(t)) {
      const tg = paintTarget(d);
      if (!tg) return;
      if (tg.mask && !['brush', 'pencil', 'eraser'].includes(t)) { toast('Switch off mask editing to use this tool on pixels.'); return; }
      const area = tg.mask ? tg.layer.mask! : tg.target!;
      const ax = tg.mask ? tg.layer.mask!.x : tg.target!.x, ay = tg.mask ? tg.layer.mask!.y : tg.target!.y;
      const dark = (() => { const v = parseInt(S().fg.slice(1), 16); return (0.299 * (v >> 16) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) < 128; })();
      const erase = tg.mask ? (t === 'eraser') !== dark : t === 'eraser' || (t === 'remove' && e.altKey);
      const color = t === 'remove' || t === 'spot-heal' ? '#ff4b4b' : tg.mask || erase ? '#ffffff' : S().fg;
      const brush = brushForTool(t, o);
      const stroke = new StrokeBuffer(ax, ay, area.canvas.width, area.canvas.height, brush, color, t === 'pencil');
      let clone: { canvas: HTMLCanvasElement; ox: number; oy: number } | undefined;
      if (t === 'clone' || t === 'heal') {
        const src = cloneSrc.current!;
        if (!src.offset || !o.cloneAligned) src.offset = { x: src.x - p.x, y: src.y - p.y };
        const snap = o.sampleAll ? flatten(d) : (() => { const c = makeCanvas(d.width, d.height); ctx2d(c).drawImage(tg.target!.canvas, tg.target!.x, tg.target!.y); return c; })();
        clone = { canvas: snap, ox: src.offset.x, oy: src.offset.y };
      }
      if (e.shiftKey && lastPaint.current && !clone) stroke.to(lastPaint.current.x, lastPaint.current.y);
      drag.current = { kind: 'paint', start: S().doc!, layer: tg.layer, target: tg.target, mask: tg.mask, stroke, erase, tool: t, clone };
      paintTo(drag.current, p);
      const shown = t === 'remove' || t === 'spot-heal' ? 0.55 : o.opacity / 100;
      S().setOv({ stroke: { layerId: tg.layer.id, buffer: stroke.buffer, x: ax, y: ay, opacity: shown, erase: t === 'remove' || t === 'spot-heal' ? false : erase, mask: tg.mask } });
    }
  }

  function paintTo(dr: Drag & { kind: 'paint' }, p: Pt) {
    if (dr.clone) dr.stroke.cloneTo(p.x, p.y, dr.clone.canvas, dr.clone.ox, dr.clone.oy);
    else dr.stroke.to(p.x, p.y);
    lastPaint.current = p;
  }

  function alphaAt(l: RasterLayer, p: Pt) {
    const x = Math.floor(p.x - l.x), y = Math.floor(p.y - l.y);
    if (x < 0 || y < 0 || x >= l.canvas.width || y >= l.canvas.height) return 0;
    return ctx2d(l.canvas).getImageData(x, y, 1, 1).data[3];
  }

  function bucket(d: Doc, p: Pt) {
    const tg = paintTarget(d);
    if (!tg?.target) return;
    const o = S().opts;
    const px = o.sampleAll ? mergedPixels(d) : layerPixels(d);
    let sel = wand(px.data, d.width, d.height, Math.floor(p.x), Math.floor(p.y), o.tolerance, o.contiguous);
    if (d.selection) sel = combine(d.selection, sel, 'intersect') ?? sel;
    const paint = makeCanvas(d.width, d.height), pg = ctx2d(paint);
    pg.fillStyle = S().fg; pg.fillRect(0, 0, d.width, d.height);
    pg.globalCompositeOperation = 'destination-in'; pg.drawImage(selCanvas(sel), 0, 0);
    const L = tg.target, c = cloneCanvas(L.canvas), g = ctx2d(c);
    g.globalAlpha = o.opacity / 100;
    g.drawImage(paint, -L.x, -L.y);
    S().commit(replaceLayer(d, L.id, { ...L, canvas: c }), 'Paint bucket');
  }

  function applyCrop() {
    const c = UI().crop, d = S().doc;
    if (!c || !d) return;
    if (c.w < 1 || c.h < 1) return;
    import('@/lib/compose/actions').then(({ cropTo }) => { cropTo(c); UI().setCrop(null); setTimeout(() => { const nd = S().doc!; UI().setCrop({ x: 0, y: 0, w: nd.width, h: nd.height }); }, 0); });
  }

  /** Finds the object under the pointer and tints it, one request at a time. */
  function hoverAi(p: Pt) {
    const d = S().doc, a = ai.current;
    if (!d) return;
    const key = objectKey(d);
    if (a.key !== key) {
      if (a.preparing) return;
      a.preparing = true;
      void prepareAiSelect().then((k) => { a.key = k; a.preparing = false; });
      return;
    }
    if (a.busy) { a.next = p; return; }
    a.busy = true;
    void aiObjectAt(key, [{ x: p.x, y: p.y, label: 1 }], 640).then((m) => {
      a.busy = false;
      if (m) {
        const c = a.hover && a.hover.width === m.width && a.hover.height === m.height ? a.hover : document.createElement('canvas');
        c.width = m.width; c.height = m.height;
        const img = new ImageData(m.width, m.height);
        for (let i = 0; i < m.data.length; i++) if (m.data[i] > 0.5) { img.data[i * 4] = 90; img.data[i * 4 + 1] = 171; img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = 110; }
        ctx2d(c).putImageData(img, 0, 0);
        a.hover = c; a.hoverKey = key;
      } else a.hover = null;
      markOver();
      const next = a.next;
      a.next = null;
      if (next && S().tool === 'ai-select') hoverAi(next);
    });
  }

  function onMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const p = toDoc(e);
    pointer.current = p;
    sendCursor(p.x, p.y);
    UI().setCursor({ x: Math.floor(p.x), y: Math.floor(p.y) });
    markOver();
    const dr = drag.current;
    if (!dr) { if (S().tool === 'ai-select') hoverAi(p); return; }
    const d = S().doc!;
    const events = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent];
    switch (dr.kind) {
      case 'pan': fitMode.current = false; view.current = { ...view.current, x: dr.vx + e.clientX - dr.sx, y: dr.vy + e.clientY - dr.sy }; markMain(); return;
      case 'brushAdjust': {
        const size = Math.max(1, Math.min(dr.max ?? 5000, Math.round(dr.size0 + (e.clientX - dr.sx) * (1.5 + dr.size0 / 150))));
        const hardness = Math.max(0, Math.min(100, Math.round(dr.hard0 - (e.clientY - dr.sy) * 0.6)));
        S().setOpts({ size, hardness });
        return;
      }
      case 'object': {
        dr.p1 = p;
        const last = dr.pts?.[dr.pts.length - 1];
        if (dr.pts && last && Math.hypot(p.x - last.x, p.y - last.y) * view.current.zoom > 2) dr.pts.push(p);
        markOver();
        return;
      }
      case 'guide': {
        const gd = UI().guides;
        const list = [...(dr.axis === 'v' ? gd.v : gd.h)];
        list[dr.index] = Math.round(dr.axis === 'v' ? p.x : p.y);
        UI().setGuides(dr.axis === 'v' ? { ...gd, v: list } : { ...gd, h: list });
        return;
      }
      case 'pen': {
        const path = UI().path;
        if (!path) return;
        const pts = [...path.pts];
        const a = pts[dr.index];
        if (dr.handle) {
          if (Math.hypot(p.x - a.x, p.y - a.y) * view.current.zoom < 2) return;
          // closing on the start point: the drag shapes the incoming curve, like Photoshop
          const closing = path.closed && dr.index === 0;
          const fwd = { x: p.x, y: p.y }, back = { x: 2 * a.x - p.x, y: 2 * a.y - p.y };
          // Alt breaks the handle pair: only the dragged side moves
          pts[dr.index] = e.altKey ? (closing ? { ...a, hin: back } : { ...a, hout: fwd }) : { ...a, hout: fwd, hin: back };
        }
        else {
          const dx = p.x - a.x, dy = p.y - a.y;
          const sh = (q: { x: number; y: number } | null) => (q ? { x: q.x + dx, y: q.y + dy } : null);
          pts[dr.index] = { x: p.x, y: p.y, hin: sh(a.hin), hout: sh(a.hout) };
        }
        UI().setPath({ ...path, pts });
        return;
      }
      case 'move': {
        const dx = Math.round(p.x - dr.p0.x), dy = Math.round(p.y - dr.p0.y);
        const l = dr.start.layers.find((x) => x.id === dr.id)!;
        const patch = A.moveOffsets(l, dr.x, dr.y, dr.mx, dr.my, dx, dy, S().maskEdit);
        S().patch(replaceLayer(dr.start, dr.id, patch));
        return;
      }
      case 'marquee': dr.p1 = p; dr.shift = e.shiftKey; return;
      case 'lasso': case 'quick': for (const ev of events) dr.pts.push(toDoc(ev)); return;
      case 'gradient': dr.p1 = p; return;
      case 'shape': dr.p1 = p; dr.shift = e.shiftKey; return;
      case 'paint': for (const ev of events) paintTo(dr, toDoc(ev)); markMain(); return;
      case 'pixel': for (const ev of events) { const q = toDoc(ev); dr.work.to(q.x, q.y); } markMain(); return;
      case 'crop': {
        const aspectKey = S().opts.cropAspect;
        const ratio = aspectKey === 'original' ? d.width / d.height : ASPECTS[aspectKey] ?? null;
        let b = { ...dr.box0 };
        const dx = p.x - dr.p0.x, dy = p.y - dr.p0.y;
        if (dr.handle === 'move') { b.x += dx; b.y += dy; }
        else if (dr.handle === 'new') b = normBox(dr.p0, p, false);
        else {
          if (dr.handle.includes('w')) { b.x += dx; b.w -= dx; }
          if (dr.handle.includes('e')) b.w += dx;
          if (dr.handle.includes('n')) { b.y += dy; b.h -= dy; }
          if (dr.handle.includes('s')) b.h += dy;
          if (b.w < 0) { b.x += b.w; b.w = -b.w; }
          if (b.h < 0) { b.y += b.h; b.h = -b.h; }
        }
        if (ratio && dr.handle !== 'move') {
          if (dr.handle === 'n' || dr.handle === 's') b.w = b.h * ratio; else b.h = b.w / ratio;
        }
        UI().setCrop(b);
        return;
      }
      case 'xf': {
        const x = UI().xf!;
        const m0 = dr.m0;
        let m: DOMMatrix;
        if (dr.handle === 'move') m = new DOMMatrix().translate(p.x - dr.p0.x, p.y - dr.p0.y).multiply(m0);
        else if (dr.handle === 'rotate') {
          const c = new DOMPoint(x.box.x + x.box.w / 2, x.box.y + x.box.h / 2).matrixTransform(m0);
          let a = Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(dr.p0.y - c.y, dr.p0.x - c.x);
          if (e.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
          m = new DOMMatrix().translate(c.x, c.y).rotate(a * 180 / Math.PI).translate(-c.x, -c.y).multiply(m0);
        } else {
          const h = HANDLES.find(([id]) => id === dr.handle)!;
          const ax = x.box.x + x.box.w * (1 - h[1]), ay = x.box.y + x.box.h * (1 - h[2]);
          const inv = m0.inverse(), lp = new DOMPoint(p.x, p.y).matrixTransform(inv);
          const hx = x.box.x + x.box.w * h[1], hy = x.box.y + x.box.h * h[2];
          let sx = h[1] === 0.5 ? 1 : (lp.x - ax) / (hx - ax || 1);
          let sy = h[2] === 0.5 ? 1 : (lp.y - ay) / (hy - ay || 1);
          const corner = h[1] !== 0.5 && h[2] !== 0.5;
          if (corner && !e.shiftKey) { const s = Math.abs(sx) > Math.abs(sy) ? sx : sy; sx = s; sy = s; }
          m = m0.multiply(new DOMMatrix().translate(ax, ay).scale(sx || 0.01, sy || 0.01).translate(-ax, -ay));
        }
        UI().setXf({ ...x, m });
        S().setOv({ transform: { layerId: x.layerId, m } });
        return;
      }
    }
  }

  async function onUp(e: React.PointerEvent<HTMLCanvasElement>) {
    const dr = drag.current;
    if (e.button === 2 && dr?.kind !== 'brushAdjust') return;
    drag.current = null;
    markOver();
    if (!dr) return;
    const d = S().doc!;
    const o = S().opts;
    switch (dr.kind) {
      case 'move': {
        const moved = S().doc!;
        if (moved !== dr.start) commitFrom(dr.start, moved, 'Move');
        return;
      }
      case 'marquee': {
        const r = normBox(dr.p0, dr.p1, dr.shift);
        if (r.w < 1 || r.h < 1) { if (dr.mode === 'new' && d.selection) S().commit({ ...d, selection: null }, 'Deselect'); return; }
        let sel = dr.ellipse ? ellipseSel(d.width, d.height, r) : rectSel(d.width, d.height, r);
        if (o.feather) sel = featherSel(sel, o.feather);
        S().commit({ ...d, selection: combine(d.selection, sel, dr.mode) }, dr.ellipse ? 'Elliptical marquee' : 'Rectangular marquee');
        return;
      }
      case 'lasso': {
        if (dr.pts.length < 3) return;
        let sel = polySel(d.width, d.height, dr.pts);
        if (o.feather) sel = featherSel(sel, o.feather);
        S().commit({ ...d, selection: combine(d.selection, sel, dr.mode) }, 'Lasso');
        return;
      }
      case 'quick': {
        const px = o.sampleAll ? mergedPixels(d) : layerPixels(d);
        const step = Math.max(1, Math.floor(dr.pts.length / 60));
        const sel = quickSelect(px.data, d.width, d.height, dr.pts.filter((_, i) => i % step === 0), o.size / 2);
        S().commit({ ...d, selection: combine(d.selection, sel, dr.mode) }, 'Quick selection');
        return;
      }
      case 'gradient': {
        if (Math.hypot(dr.p1.x - dr.p0.x, dr.p1.y - dr.p0.y) < 1) return;
        const tg = paintTarget(d);
        if (!tg) return;
        const area = tg.mask ? tg.layer.mask! : tg.target!;
        const ax = tg.mask ? tg.layer.mask!.x : tg.target!.x, ay = tg.mask ? tg.layer.mask!.y : tg.target!.y;
        const paint = makeCanvas(area.canvas.width, area.canvas.height), pg = ctx2d(paint);
        const a = { x: dr.p0.x - ax, y: dr.p0.y - ay }, b = { x: dr.p1.x - ax, y: dr.p1.y - ay };
        const grad = o.gradientType === 'radial' ? pg.createRadialGradient(a.x, a.y, 0, a.x, a.y, Math.hypot(b.x - a.x, b.y - a.y)) : pg.createLinearGradient(a.x, a.y, b.x, b.y);
        const fg = tg.mask ? '#ffffff' : S().fg, bg = tg.mask ? 'rgba(255,255,255,0)' : o.gradientToTransparent ? 'rgba(0,0,0,0)' : S().bg;
        grad.addColorStop(0, fg); grad.addColorStop(1, bg);
        pg.fillStyle = grad; pg.fillRect(0, 0, paint.width, paint.height);
        clipToSelection(paint, ax, ay, d.selection, selCanvas);
        const c = tg.mask ? makeCanvas(area.canvas.width, area.canvas.height) : cloneCanvas(area.canvas), g = ctx2d(c);
        g.globalAlpha = o.opacity / 100;
        g.drawImage(paint, 0, 0);
        const next = tg.mask ? replaceLayer(d, tg.layer.id, { mask: { ...tg.layer.mask!, canvas: c } }) : replaceLayer(d, tg.layer.id, { ...tg.target!, canvas: c });
        S().commit(next, 'Gradient');
        return;
      }
      case 'shape': {
        const r = normBox(dr.p0, dr.p1, dr.shift);
        if (r.w < 2 && r.h < 2) return;
        const tool = S().tool as 'rect' | 'ellipse' | 'line' | 'polygon' | 'star';
        const shape = {
          type: tool, w: tool === 'line' ? dr.p1.x - dr.p0.x : r.w, h: tool === 'line' ? dr.p1.y - dr.p0.y : r.h,
          fill: o.shapeFill ? S().fg : null, stroke: o.shapeStroke || tool === 'line' ? (tool === 'line' ? S().fg : S().bg) : null,
          strokeWidth: o.strokeWidth, radius: o.radius, sides: o.sides,
        };
        S().commit(insertAbove(d, shapeLayer(shape, r.x, r.y)), `New ${tool === 'rect' ? 'rectangle' : tool}`);
        return;
      }
      case 'crop': return;
      case 'xf': return;
      case 'brushAdjust': case 'pen': return;
      case 'guide': {
        // dropping a guide back on the ruler removes it
        const sp = screenOf(e);
        if (sp.x < RULER || sp.y < RULER || sp.x > box.w || sp.y > box.h) {
          const gd = UI().guides;
          UI().setGuides(dr.axis === 'v' ? { ...gd, v: gd.v.filter((_, i) => i !== dr.index) } : { ...gd, h: gd.h.filter((_, i) => i !== dr.index) });
        }
        return;
      }
      case 'object': {
        markOver();
        if (dr.pts) { await A.objectSelectLasso(dr.pts, dr.mode); return; }
        const r = normBox(dr.p0, dr.p1, false);
        if (r.w < 4 || r.h < 4) return;
        await A.objectSelect(r, dr.mode);
        return;
      }
      case 'pixel': {
        const next = replaceLayer(dr.start, dr.layer.id, { ...dr.layer, canvas: dr.work.canvas });
        S().setOv({});
        commitFrom(dr.start, next, { blur: 'Blur', sharpen: 'Sharpen', smudge: 'Smudge', dodge: 'Dodge', burn: 'Burn', sponge: 'Sponge' }[dr.work.tool]);
        return;
      }
      case 'paint': {
        const { stroke } = dr;
        if (dr.tool === 'remove' || dr.tool === 'spot-heal') {
          S().setOv({});
          if (dr.tool === 'remove' && !(await requirePro('remove'))) return;
          if (dr.tool === 'remove' && !o.removeEach) {
            // collect strokes: paint every target first, then remove them all at once (Alt paints out)
            const prev = UI().removeMask;
            const m = prev && prev.width === d.width && prev.height === d.height ? cloneCanvas(prev) : makeCanvas(d.width, d.height);
            const g = ctx2d(m);
            g.globalCompositeOperation = dr.erase ? 'destination-out' : 'source-over';
            g.drawImage(stroke.buffer, stroke.x, stroke.y);
            UI().setRemoveMask(m);
            return;
          }
          const hole = new Uint8Array(d.width * d.height);
          const bp = ctx2d(stroke.buffer).getImageData(0, 0, stroke.buffer.width, stroke.buffer.height).data;
          for (let y = 0; y < stroke.buffer.height; y++) for (let x = 0; x < stroke.buffer.width; x++) {
            const dx = x + stroke.x, dy = y + stroke.y;
            if (dx < 0 || dy < 0 || dx >= d.width || dy >= d.height) continue;
            if (bp[(y * stroke.buffer.width + x) * 4 + 3] > 16) hole[dy * d.width + dx] = 1;
          }
          if (dr.tool === 'remove') await aiRemove(hole, 'AI remove');
          else await contentAwareSelection(hole, 'Spot healing');
          return;
        }
        clipToSelection(stroke.buffer, stroke.x, stroke.y, d.selection, selCanvas);
        const area = dr.mask ? dr.layer.mask!.canvas : dr.target!.canvas;
        const c = cloneCanvas(area), g = ctx2d(c);
        if (dr.tool === 'heal' && dr.clone) {
          const pad = Math.ceil(o.size);
          const x0 = Math.max(0, Math.floor(stroke.dirty.x0 - stroke.x - pad)), y0 = Math.max(0, Math.floor(stroke.dirty.y0 - stroke.y - pad));
          const x1 = Math.min(c.width, Math.ceil(stroke.dirty.x1 - stroke.x + pad)), y1 = Math.min(c.height, Math.ceil(stroke.dirty.y1 - stroke.y + pad));
          const w = x1 - x0, h = y1 - y0;
          if (w > 0 && h > 0) {
            const dst = g.getImageData(x0, y0, w, h);
            const srcC = makeCanvas(w, h);
            ctx2d(srcC).drawImage(dr.clone.canvas, -(x0 + stroke.x + dr.clone.ox), -(y0 + stroke.y + dr.clone.oy));
            const src = ctx2d(srcC).getImageData(0, 0, w, h);
            const cov = ctx2d(stroke.buffer).getImageData(x0, y0, w, h);
            const alpha = new Uint8ClampedArray(w * h);
            for (let i = 0; i < w * h; i++) alpha[i] = cov.data[i * 4 + 3] * (o.opacity / 100);
            const out = heal(dst.data, src.data, alpha, w, h, o.size / 2);
            g.putImageData(new ImageData(new Uint8ClampedArray(out), w, h), x0, y0);
          }
        } else {
          g.globalAlpha = o.opacity / 100;
          g.globalCompositeOperation = dr.erase ? 'destination-out' : 'source-over';
          g.drawImage(stroke.buffer, 0, 0);
        }
        const next = dr.mask
          ? replaceLayer(dr.start, dr.layer.id, { mask: { ...dr.layer.mask!, canvas: c } })
          : replaceLayer(dr.start, dr.layer.id, { ...dr.target!, canvas: c });
        S().setOv({});
        const labels: Partial<Record<ToolId, string>> = { brush: 'Brush', pencil: 'Pencil', eraser: 'Eraser', clone: 'Clone stamp', heal: 'Healing brush' };
        commitFrom(dr.start, next, `${labels[dr.tool] ?? 'Paint'}${dr.mask ? ' (mask)' : ''}`);
        return;
      }
    }
    void e;
  }

  const cursor = cursorFor(tool);
  return (
    <div className="cx-viewport" ref={wrap}>
      <canvas ref={main} className="cx-canvas" aria-hidden="true" />
      <canvas ref={over} className="cx-overlay" style={{ cursor }}
        tabIndex={0}
        role="img" aria-label={`${doc.name}, ${doc.width} by ${doc.height} pixels. Current tool: ${tool}. Brush ${size} pixels.`}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onPointerLeave={() => { pointer.current = null; ai.current.hover = null; UI().setCursor(null); markOver(); }}
        onDoubleClick={(e) => { if (S().tool === 'polygon-lasso') finishPoly(e); if (S().tool === 'crop') applyCrop(); }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (e.altKey || drag.current) return;
          UI().setMenu({ kind: BRUSHY.includes(S().tool) ? 'brush' : 'canvas', x: e.clientX, y: e.clientY, doc: toDoc(e) });
        }} />
      {editingId && (() => {
        const l = doc.layers.find((x) => x.id === editingId);
        if (l?.kind !== 'text') return null;
        return <textarea ref={textBox} className="cx-text-edit" aria-label="Type your text" spellCheck={false} value={l.text.content}
          onChange={(e) => { typeText(e.target.value); placeText(); }}
          onBlur={finishText}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); textBox.current?.blur(); } }} />;
      })()}
    </div>
  );
}

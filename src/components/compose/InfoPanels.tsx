'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { rgbToHex } from '@/lib/compose/adjust';
import { ctx2d } from '@/lib/compose/doc';
import { sampleDoc, thumbnail } from '@/lib/compose/render';
import { bounds as selBounds } from '@/lib/compose/selection';
import { useCompose, useComposePrefs } from '@/lib/compose/store';
import { ColorPicker, RangeBar } from './Controls';
import { useComposeUI } from '@/lib/compose/ui';

const S = () => useCompose.getState();

export function NavigatorPanel() {
  const doc = useCompose((s) => s.doc);
  const rect = useComposeUI((s) => s.viewRect);
  const zoom = useComposeUI((s) => s.zoom);
  const ref = useRef<HTMLCanvasElement>(null);
  const box = useRef({ x: 0, y: 0, w: 1, h: 1 });
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [thumbDoc, setThumbDoc] = useState(doc);
  // refresh the thumbnail at most a few times a second
  useEffect(() => { const t = setTimeout(() => setThumbDoc(doc), 250); return () => clearTimeout(t); }, [doc]);
  const thumb = useMemo(() => (thumbDoc ? thumbnail(thumbDoc, 640) : null), [thumbDoc]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(c);
    return () => ro.disconnect();
  }, [doc]);
  useEffect(() => {
    const c = ref.current;
    if (!c || !thumb || !doc || !size.w || !size.h) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(size.w * dpr); c.height = Math.round(size.h * dpr);
    const g = ctx2d(c);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the whole image, letterboxed at its own aspect ratio
    const k = Math.min(size.w / doc.width, size.h / doc.height);
    const w = doc.width * k, h = doc.height * k, x = (size.w - w) / 2, y = (size.h - h) / 2;
    box.current = { x, y, w, h };
    g.imageSmoothingQuality = 'high';
    g.drawImage(thumb, x, y, w, h);
    if (rect) {
      const rx = Math.max(x, x + rect.x * k), ry = Math.max(y, y + rect.y * k);
      const rw = Math.min(x + w, x + (rect.x + rect.w) * k) - rx, rh = Math.min(y + h, y + (rect.y + rect.h) * k) - ry;
      g.strokeStyle = '#ff4b4b'; g.lineWidth = 1.5;
      if (rw > 0 && rh > 0) g.strokeRect(rx + 0.75, ry + 0.75, Math.max(1, rw - 1.5), Math.max(1, rh - 1.5));
    }
  }, [thumb, rect, doc, size]);
  if (!doc) return <p className="cx-empty muted cx-hint">Open a document to navigate it.</p>;
  const go = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), b = box.current;
    const fx = Math.max(0, Math.min(1, (e.clientX - r.left - b.x) / b.w)), fy = Math.max(0, Math.min(1, (e.clientY - r.top - b.y) / b.h));
    useComposeUI.getState().center(fx * doc.width, fy * doc.height);
  };
  const centre = () => (rect ? { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 } : { x: doc.width / 2, y: doc.height / 2 });
  const log = Math.log2(zoom);
  return (
    <div className="cx-nav">
      <div className="cx-nav-view">
        <canvas ref={ref} className="cx-nav-thumb" aria-label="Navigator. Click or drag to move the view."
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); go(e); }}
          onPointerMove={(e) => { if (e.buttons) go(e); }}
          onWheel={(e) => { const c = centre(); useComposeUI.getState().center(c.x, c.y, Math.max(1 / 32, Math.min(32, zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2)))); }} />
      </div>
      <div className="cx-nav-zoom">
        <button type="button" className="icon-btn" aria-label="Zoom out" title="Zoom out" onClick={() => useComposeUI.getState().view('out')}>−</button>
        <RangeBar label="Zoom" min={-5} max={5} step={0.05} value={log}
          onChange={(v) => { const c = centre(); useComposeUI.getState().center(c.x, c.y, 2 ** v); }} />
        <button type="button" className="icon-btn" aria-label="Zoom in" title="Zoom in" onClick={() => useComposeUI.getState().view('in')}>+</button>
        <span className="mono">{Math.round(zoom * 100)}%</span>
      </div>
    </div>
  );
}

export function HistogramPanel() {
  const doc = useCompose((s) => s.doc);
  const ref = useRef<HTMLCanvasElement>(null);
  const [d, setD] = useState(doc);
  useEffect(() => { const t = setTimeout(() => setD(doc), 300); return () => clearTimeout(t); }, [doc]);
  useEffect(() => {
    const c = ref.current;
    if (!c || !d) return;
    const t = thumbnail({ ...d, layers: d.layers }, 300);
    const px = ctx2d(t).getImageData(0, 0, t.width, t.height).data;
    const h = [new Float32Array(256), new Float32Array(256), new Float32Array(256)];
    for (let i = 0; i < px.length; i += 4) { h[0][px[i]]++; h[1][px[i + 1]]++; h[2][px[i + 2]]++; }
    const max = Math.max(...h.map((a) => Math.max(...a.slice(2, 254))));
    c.width = 256; c.height = 100;
    const g = ctx2d(c);
    g.fillStyle = '#0c0c0d'; g.fillRect(0, 0, 256, 100);
    g.globalCompositeOperation = 'lighter';
    ['#e05a5a', '#5ac86b', '#5a8ae0'].forEach((col, ch) => {
      g.fillStyle = col; g.globalAlpha = 0.75;
      for (let x = 0; x < 256; x++) { const v = Math.min(1, h[ch][x] / max) * 100; g.fillRect(x, 100 - v, 1, v); }
    });
  }, [d]);
  return <canvas ref={ref} className="cx-hist" aria-label="Histogram of the composite image" />;
}

export function InfoPanel() {
  const doc = useCompose((s) => s.doc);
  const cursor = useComposeUI((s) => s.cursor);
  const [rgb, setRgb] = useState<number[] | null>(null);
  useEffect(() => {
    const inside = !!cursor && !!doc && cursor.x >= 0 && cursor.y >= 0 && cursor.x < doc.width && cursor.y < doc.height;
    const t = setTimeout(() => setRgb(inside ? sampleDoc(doc!, cursor!.x, cursor!.y, 1).map(Math.round) : null), 40);
    return () => clearTimeout(t);
  }, [cursor, doc]);
  if (!doc) return null;
  const b = doc.selection ? selBounds(doc.selection) : null;
  return (
    <dl className="cx-info mono">
      <div><dt>R G B</dt><dd>{rgb ? `${rgb[0]} ${rgb[1]} ${rgb[2]}` : '—'}</dd></div>
      <div><dt>Hex</dt><dd>{rgb ? rgbToHex(rgb[0], rgb[1], rgb[2]) : '—'}</dd></div>
      <div><dt>X Y</dt><dd>{cursor ? `${cursor.x} ${cursor.y}` : '—'}</dd></div>
      <div><dt>Document</dt><dd>{doc.width} × {doc.height}</dd></div>
      <div><dt>Selection</dt><dd>{b ? `${b.w} × ${b.h} at ${b.x}, ${b.y}` : 'none'}</dd></div>
      <div><dt>Layers</dt><dd>{doc.layers.length}</dd></div>
    </dl>
  );
}

export function ColorPanel() {
  const fg = useCompose((s) => s.fg), bg = useCompose((s) => s.bg);
  const [target, setTarget] = useState<'fg' | 'bg'>('fg');
  const value = target === 'fg' ? fg : bg;
  const set = (hex: string) => (target === 'fg' ? S().setColors(hex, S().bg) : S().setColors(S().fg, hex));
  return (
    <div className="cx-color-panel">
      <div className="cx-color-targets" role="radiogroup" aria-label="Color to edit">
        {(['fg', 'bg'] as const).map((t) => <button key={t} type="button" role="radio" aria-checked={target === t}
          className="cx-color-target" onClick={() => setTarget(t)}>
          <span style={{ background: t === 'fg' ? fg : bg }} />{t === 'fg' ? 'Foreground' : 'Background'}
        </button>)}
      </div>
      <ColorPicker key={target} value={value} onChange={set} />
    </div>
  );
}

const SWATCHES = ['#000000', '#ffffff', '#808080', '#c0c0c0', '#ff0000', '#ff7f00', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#7f00ff', '#ff00ff',
  '#8b4513', '#d2b48c', '#f5deb3', '#2e8b57', '#4682b4', '#191970', '#800000', '#ff6f61', '#ffd166', '#06d6a0', '#118ab2', '#073b4c'];

export function SwatchesPanel() {
  const recent = useComposePrefs((s) => s.recent);
  const pick = (c: string, e: React.MouseEvent) => (e.altKey || e.shiftKey ? S().setColors(S().fg, c) : S().setColors(c, S().bg));
  return (
    <div className="cx-swatch-panel">
      {!!recent.length && <><span className="cx-props-label">Recent</span><div className="cx-swatch-grid">{recent.map((c) => <button key={c} type="button" style={{ background: c }} aria-label={c} title={c} onClick={(e) => pick(c, e)} />)}</div></>}
      <span className="cx-props-label">Swatches · click for foreground, Alt-click for background</span>
      <div className="cx-swatch-grid">{SWATCHES.map((c) => <button key={c} type="button" style={{ background: c }} aria-label={c} title={c} onClick={(e) => pick(c, e)} />)}</div>
    </div>
  );
}

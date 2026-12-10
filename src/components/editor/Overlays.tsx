'use client';

// Interactive layers drawn over the photo: crop frame, retouch spots, and mask handles / brush.
// Spots and masks are stored in source-image coordinates; these components map them to the
// screen through the same geometry the shader uses.

import { useEffect, useRef, useState } from 'react';
import { useEditor } from '@/store/editor';
import { ASPECTS, frameSize, type Crop } from '@/lib/recipe/recipe';
import { sourceToOut, type Pt } from '@/lib/engine/geometry';
import { newId } from '@/lib/storage';

export type Geo = { left: number; top: number; width: number; height: number; uncropped: boolean };
type ToSource = (clientX: number, clientY: number) => [number, number] | null;

const live = (fn: Parameters<ReturnType<typeof useEditor.getState>['live']>[0]) => useEditor.getState().live(fn);
const commit = (label: string) => useEditor.getState().commit(label);

function useMapper(geo: Geo) {
  const recipe = useEditor((s) => s.recipe);
  const source = useEditor((s) => s.source);
  const engine = useEditor((s) => s.engine);
  const toScreen = (p: Pt): Pt => {
    if (!source) return [0, 0];
    const [u, v] = sourceToOut(p, recipe, source.width, source.height, geo.uncropped);
    return [geo.left + u * geo.width, geo.top + v * geo.height];
  };
  // screen pixels per source pixel (ignores perspective, fine for handle sizes)
  const disp = engine ? engine.displaySize(geo.uncropped)[0] : source?.width ?? 1;
  const pxPerSrc = geo.width / Math.max(1, disp) * (recipe.geoScale / 100);
  const longEdge = source ? Math.max(source.width, source.height) : 1;
  return { toScreen, pxPerSrc, longEdge, source, recipe };
}

// ---------- crop ----------
type HandleId = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export function CropOverlay({ geo }: { geo: Geo }) {
  const crop = useEditor((s) => s.recipe.crop);
  const source = useEditor((s) => s.source);
  const [fw, fh] = source ? frameSize(source.width, source.height, crop) : [1, 1];

  const begin = (h: HandleId) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY, c: { ...crop } };
    const a = ASPECTS.find((x) => x.id === crop.aspect);
    const ratio = crop.aspect === 'free' ? null : crop.aspect === 'original' ? fw / fh : a?.ratio ?? null;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - start.x) / geo.width, dy = (ev.clientY - start.y) / geo.height;
      let { x, y, w, h: hh } = start.c;
      if (h === 'move') {
        x = Math.min(1 - w, Math.max(0, x + dx)); y = Math.min(1 - hh, Math.max(0, y + dy));
      } else {
        if (h.includes('w')) { const nx = Math.min(x + w - 0.02, Math.max(0, x + dx)); w += x - nx; x = nx; }
        if (h.includes('e')) w = Math.min(1 - x, Math.max(0.02, w + dx));
        if (h.includes('n')) { const ny = Math.min(y + hh - 0.02, Math.max(0, y + dy)); hh += y - ny; y = ny; }
        if (h.includes('s')) hh = Math.min(1 - y, Math.max(0.02, hh + dy));
        if (ratio) {
          // keep the pixel aspect: derive height from width (or width from height for top/bottom handles)
          if (h === 'n' || h === 's') { w = Math.min(1 - x, (hh * fh * ratio) / fw); }
          else { const nh = (w * fw) / ratio / fh; if (h.includes('n')) y = Math.max(0, y + hh - nh); hh = Math.min(1 - y, nh); w = (hh * fh * ratio) / fw; }
        }
      }
      live((r) => { r.crop = { ...r.crop, x, y, w, h: hh } as Crop; });
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); commit('Crop'); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const style = { left: geo.left + crop.x * geo.width, top: geo.top + crop.y * geo.height, width: crop.w * geo.width, height: crop.h * geo.height };
  return (
    <div className="crop-box" style={style} onPointerDown={begin('move')}>
      <div className="crop-grid" />
      {(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as HandleId[]).map((h) => (
        <span key={h} className={`crop-h crop-h-${h}`} onPointerDown={begin(h)} aria-hidden="true" />
      ))}
    </div>
  );
}

// ---------- spots ----------
export function SpotOverlay({ geo, toSource }: { geo: Geo; toSource: ToSource }) {
  const spots = useEditor((s) => s.recipe.spots);
  const active = useEditor((s) => s.activeSpot);
  const settings = useEditor((s) => s.spot);
  const { toScreen, pxPerSrc, longEdge } = useMapper(geo);
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const id = useEditor.getState().activeSpot;
      if (!id || (e.key !== 'Delete' && e.key !== 'Backspace') || (e.target as HTMLElement).tagName === 'INPUT') return;
      live((r) => { r.spots = r.spots.filter((x) => x.id !== id); });
      useEditor.getState().setActiveSpot(null);
      commit('Delete spot');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const add = (e: React.PointerEvent) => {
    const p = toSource(e.clientX, e.clientY);
    if (!p) return;
    if (useEditor.getState().recipe.spots.length >= 16) return;
    const r = settings.size;
    const off = r * 2.6;
    const sx = p[0] + off < 0.98 ? p[0] + off : p[0] - off;
    const id = newId();
    live((rec) => { rec.spots.push({ id, kind: settings.kind, x: p[0], y: p[1], sx: Math.max(0.02, sx), sy: p[1], r, feather: settings.feather, opacity: settings.opacity }); });
    commit(settings.kind === 'redeye' ? 'Red-eye' : settings.kind === 'clone' ? 'Clone spot' : 'Heal spot');
    useEditor.getState().setActiveSpot(id);
  };

  const dragPoint = (id: string, which: 'dst' | 'src') => (e: React.PointerEvent) => {
    useEditor.getState().setActiveSpot(id);
    startDrag(e, (ev) => {
      const p = toSource(ev.clientX, ev.clientY);
      if (!p) return;
      live((rec) => { const s = rec.spots.find((x) => x.id === id); if (!s) return; if (which === 'dst') { s.x = p[0]; s.y = p[1]; } else { s.sx = p[0]; s.sy = p[1]; } });
    }, () => commit('Move spot'));
  };

  return (
    <div ref={layer} className="spot-layer" style={{ left: geo.left, top: geo.top, width: geo.width, height: geo.height }} onPointerDown={add}>
      {spots.map((s) => {
        const [dx, dy] = toScreen([s.x, s.y]);
        const [sx, sy] = toScreen([s.sx, s.sy]);
        const rad = Math.max(4, s.r * longEdge * pxPerSrc);
        const on = s.id === active;
        const ox = geo.left, oy = geo.top;
        return (
          <div key={s.id} className={`spot ${on ? 'is-active' : ''}`}>
            {s.kind !== 'redeye' && <>
              <svg className="spot-link" style={{ left: 0, top: 0 }} width={geo.width} height={geo.height} aria-hidden="true">
                <line x1={dx - ox} y1={dy - oy} x2={sx - ox} y2={sy - oy} />
              </svg>
              <button type="button" className="spot-ring is-src" style={{ left: sx - ox - rad, top: sy - oy - rad, width: rad * 2, height: rad * 2 }}
                aria-label="Spot source" onPointerDown={dragPoint(s.id, 'src')} />
            </>}
            <button type="button" className="spot-ring" style={{ left: dx - ox - rad, top: dy - oy - rad, width: rad * 2, height: rad * 2 }}
              aria-label={`${s.kind} spot`} onPointerDown={dragPoint(s.id, 'dst')} />
          </div>
        );
      })}
    </div>
  );
}

function startDrag(e: React.PointerEvent, onMove: (ev: PointerEvent) => void, onEnd: () => void) {
  e.stopPropagation();
  e.preventDefault();
  const move = (ev: PointerEvent) => onMove(ev);
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); onEnd(); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

// ---------- masks ----------
export function MaskOverlay({ geo, toSource }: { geo: Geo; toSource: ToSource }) {
  const masks = useEditor((s) => s.recipe.masks);
  const activeId = useEditor((s) => s.activeMask);
  const brush = useEditor((s) => s.brush);
  const { toScreen, pxPerSrc, longEdge, source } = useMapper(geo);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const mask = masks.find((m) => m.id === activeId);
  const painting = !!mask && (mask.kind === 'brush' || !!mask.raster || brush.erase);
  const ox = geo.left, oy = geo.top;

  const paint = (e: React.PointerEvent) => {
    if (!mask || !painting) return;
    const p = toSource(e.clientX, e.clientY);
    if (!p) return;
    e.preventDefault();
    const id = mask.id;
    live((r) => { r.masks.find((m) => m.id === id)?.strokes.push({ pts: [p[0], p[1]], size: brush.size, feather: brush.feather, flow: brush.flow, erase: brush.erase }); });
    let last = p;
    startDrag(e, (ev) => {
      setCursor({ x: ev.clientX, y: ev.clientY });
      const q = toSource(ev.clientX, ev.clientY);
      if (!q) return;
      if (Math.hypot(q[0] - last[0], q[1] - last[1]) < brush.size * 0.15) return;
      last = q;
      live((r) => { const st = r.masks.find((m) => m.id === id)?.strokes.at(-1); if (st) st.pts.push(q[0], q[1]); });
    }, () => commit(brush.erase ? 'Erase mask' : 'Paint mask'));
  };

  const handle = (label: string, pt: Pt, onMove: (p: Pt) => void, cls = '') => {
    const [x, y] = toScreen(pt);
    return (
      <button type="button" className={`mask-h ${cls}`} style={{ left: x - ox, top: y - oy }} aria-label={label}
        onPointerDown={(e) => startDrag(e, (ev) => { const p = toSource(ev.clientX, ev.clientY); if (p) onMove(p); }, () => commit(label))} />
    );
  };

  const brushPx = brush.size * longEdge * pxPerSrc;

  return (
    <div className={`mask-layer ${painting ? 'is-painting' : ''}`} style={{ left: geo.left, top: geo.top, width: geo.width, height: geo.height }}
      onPointerDown={paint}
      onPointerMove={(e) => painting && setCursor({ x: e.clientX, y: e.clientY })}
      onPointerLeave={() => setCursor(null)}>
      {mask && mask.kind === 'linear' && source && (() => {
        const a = toScreen([mask.linear.x0, mask.linear.y0]), b = toScreen([mask.linear.x1, mask.linear.y1]);
        return <>
          <svg className="mask-lines" width={geo.width} height={geo.height} aria-hidden="true">
            <line x1={a[0] - ox} y1={a[1] - oy} x2={b[0] - ox} y2={b[1] - oy} />
          </svg>
          {handle('Gradient start', [mask.linear.x0, mask.linear.y0], (p) => live((r) => { const m = r.masks.find((x) => x.id === mask.id)!; m.linear.x0 = p[0]; m.linear.y0 = p[1]; }))}
          {handle('Gradient end', [mask.linear.x1, mask.linear.y1], (p) => live((r) => { const m = r.masks.find((x) => x.id === mask.id)!; m.linear.x1 = p[0]; m.linear.y1 = p[1]; }), 'is-end')}
        </>;
      })()}
      {mask && mask.kind === 'radial' && source && (() => {
        const { cx, cy, rx, ry, angle } = mask.radial;
        const [x, y] = toScreen([cx, cy]);
        const w = rx * source.width * pxPerSrc * 2, h = ry * source.height * pxPerSrc * 2;
        const rot = (angle * Math.PI) / 180;
        const ex: Pt = [cx + (Math.cos(rot) * rx), cy + (Math.sin(rot) * rx * source.width) / source.height];
        const ey: Pt = [cx - (Math.sin(rot) * ry * source.height) / source.width, cy + Math.cos(rot) * ry];
        return <>
          <div className="mask-ellipse" style={{ left: x - ox - w / 2, top: y - oy - h / 2, width: w, height: h, transform: `rotate(${angle}deg)` }} />
          {handle('Move radial mask', [cx, cy], (p) => live((r) => { const m = r.masks.find((q) => q.id === mask.id)!; m.radial.cx = p[0]; m.radial.cy = p[1]; }))}
          {handle('Radial width', ex, (p) => live((r) => { const m = r.masks.find((q) => q.id === mask.id)!; m.radial.rx = Math.max(0.01, Math.hypot(p[0] - cx, ((p[1] - cy) * source.height) / source.width)); }), 'is-end')}
          {handle('Radial height', ey, (p) => live((r) => { const m = r.masks.find((q) => q.id === mask.id)!; m.radial.ry = Math.max(0.01, Math.hypot(((p[0] - cx) * source.width) / source.height, p[1] - cy)); }), 'is-end')}
        </>;
      })()}
      {painting && cursor && (
        <div className="brush-cursor" style={{ left: cursor.x - (geo.left + (document.querySelector('.stage')?.getBoundingClientRect().left ?? 0)) - brushPx, top: cursor.y - (geo.top + (document.querySelector('.stage')?.getBoundingClientRect().top ?? 0)) - brushPx, width: brushPx * 2, height: brushPx * 2 }} />
      )}
      {!mask && masks.length === 0 && <div className="mask-hint">Choose a mask type in the panel to start</div>}
    </div>
  );
}

'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createEngine, isBasicEngine } from '@/lib/engine/create';
import { BASIC_MODE_NOTE } from '@/lib/engine/cpu-engine';
import { Engine } from '@/lib/engine/engine';
import { useEditor } from '@/store/editor';
import { pickWhiteBalance } from '@/lib/editor-actions';
import { CropOverlay, MaskOverlay, SpotOverlay, type Geo } from './Overlays';
import { outToSource } from '@/lib/engine/geometry';
import Link from 'next/link';

const MOBILE = 860;

/** Height of the stage hidden behind an open mobile sheet, in CSS px. */
function sheetCover(stage: HTMLElement): number {
  const { sheet } = useEditor.getState();
  if (!sheet || window.innerWidth > MOBILE) return 0;
  const panel = document.querySelector<HTMLElement>(sheet === 'adjust' ? '.panel-right' : '.panel-left');
  if (!panel) return 0;
  return Math.max(0, stage.getBoundingClientRect().bottom - panel.getBoundingClientRect().top);
}

type Geometry = { dpr: number; scale: number; fitScale: number; cx: number; cy: number; ow: number; oh: number; uncropped: boolean };

export function Viewport({ empty, overlay }: { empty?: ReactNode; overlay?: ReactNode }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<{ detail: string; interrupted: boolean } | null>(null);
  const [basicMode, setBasicMode] = useState(false);
  const [zoomLabel, setZoomLabel] = useState('—');
  const [geo, setGeo] = useState<Geo | null>(null);
  const hasImage = useEditor((s) => !!s.image);
  const compare = useEditor((s) => s.compare);
  const holding = useEditor((s) => s.holding);
  const picking = useEditor((s) => s.picking);
  const tool = useEditor((s) => s.tool);
  const fit = useEditor((s) => s.view.fit);
  const geometryRef = useRef<() => Geometry | null>(() => null);

  useEffect(() => {
    const stage = stageRef.current!, canvas = canvasRef.current!;
    let engine: Engine;
    try {
      // without WebGL 2 this falls back to the basic processor engine instead of failing
      engine = createEngine(canvas);
    } catch (e) {
      let active = true;
      const detail = e instanceof Error ? e.message : 'The graphics engine could not start.';
      queueMicrotask(() => { if (active) setError({ detail, interrupted: false }); });
      return () => { active = false; };
    }
    useEditor.getState().setEngine(engine);
    const basic = isBasicEngine(engine);
    queueMicrotask(() => setBasicMode(basic));
    const cur = useEditor.getState().image;
    if (cur) engine.setImage(cur);

    let raf = 0, recipeDirty = true, lastHist = 0;
    let histTimer: ReturnType<typeof setTimeout> | undefined;
    let sheetTimer: ReturnType<typeof setTimeout> | undefined;

    const onContextLost = () => {
      cancelAnimationFrame(raf);
      clearTimeout(histTimer);
      clearTimeout(sheetTimer);
      geometryRef.current = () => null;
      useEditor.getState().setEngine(null);
      useEditor.getState().setHistogram(null);
      setGeo(null);
      setError({ detail: 'The browser lost the WebGL 2 connection.', interrupted: true });
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    const geometry = (): Geometry => {
      const dpr = window.devicePixelRatio || 1;
      const s = useEditor.getState();
      const uncropped = s.tool === 'crop';
      const [ow, oh] = engine.displaySize(uncropped);
      const side = s.compare === 'side' && !uncropped;
      const cw = side ? canvas.width / 2 : canvas.width, ch = canvas.height;
      const pad = (window.innerWidth <= MOBILE ? 12 : uncropped ? 48 : 32) * dpr;
      const vh = Math.max(ch - sheetCover(stage) * dpr, ch * 0.3);
      const fitScale = Math.min((cw - pad * 2) / ow, (vh - pad * 2) / oh);
      const scale = s.view.fit ? fitScale : s.view.zoom * dpr;
      return { dpr, scale, fitScale, cx: cw / 2 + s.view.px * dpr, cy: vh / 2 + s.view.py * dpr, ow, oh, uncropped };
    };
    geometryRef.current = () => (engine.width ? geometry() : null);

    const runHistogram = () => {
      lastHist = performance.now();
      useEditor.getState().setHistogram(engine.histogram());
    };

    const frame = () => {
      raf = 0;
      const s = useEditor.getState();
      if (!s.image || !engine.width || engine.isLost) { setGeo(null); return; }
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(stage.clientWidth * dpr), h = Math.round(stage.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      if (recipeDirty) {
        engine.setRecipe(s.preview ?? s.recipe);
        recipeDirty = false;
        clearTimeout(histTimer);
        if (performance.now() - lastHist > 90) runHistogram();
        else histTimer = setTimeout(() => { engine.setRecipe(useEditor.getState().preview ?? useEditor.getState().recipe); runHistogram(); useEditor.getState().redraw(); }, 90);
      }
      const g = geometry();
      const activeIndex = s.tool === 'mask' && s.showMask ? s.recipe.masks.findIndex((m) => m.id === s.activeMask) : -1;
      const opts = { showMask: activeIndex, visualize: s.tool === 'heal' && s.visualizeSpots, uncropped: g.uncropped };
      if (s.compare === 'side' && !g.uncropped) {
        const half = Math.floor(canvas.width / 2);
        engine.draw(g, { ...opts, bypass: true, viewport: [0, 0, half, canvas.height] });
        engine.draw(g, { ...opts, viewport: [half, 0, canvas.width - half, canvas.height], clear: false });
      } else {
        engine.draw(g, { ...opts, split: s.compare === 'split' ? s.split.x : -1, bypass: s.holding });
      }
      setZoomLabel(`${Math.round((g.scale / g.dpr) * 100)}%`);
      const dw = (g.ow * g.scale) / g.dpr, dh = (g.oh * g.scale) / g.dpr;
      const offX = s.compare === 'side' && !g.uncropped ? stage.clientWidth / 2 : 0;
      setGeo({ left: offX + g.cx / g.dpr - dw / 2, top: g.cy / g.dpr - dh / 2, width: dw, height: dh, uncropped: g.uncropped });
    };
    const request = (recipe = false) => {
      if (engine.isLost) return;
      if (recipe) recipeDirty = true;
      if (!raf) raf = requestAnimationFrame(frame);
    };

    const unsub = useEditor.subscribe((s, p) => {
      if (engine.isLost) return;
      if (s.image !== p.image && s.image) { engine.setImage(s.image); request(true); return; }
      if (s.recipe !== p.recipe || s.preview !== p.preview) request(true);
      else if (s.view !== p.view || s.split !== p.split || s.compare !== p.compare || s.holding !== p.holding || s.sheet !== p.sheet || s.tool !== p.tool || s.showMask !== p.showMask || s.activeMask !== p.activeMask || s.visualizeSpots !== p.visualizeSpots) request();
      else if (s.tick !== p.tick) request(true);
      if (s.sheet !== p.sheet) {
        clearTimeout(sheetTimer);
        sheetTimer = setTimeout(request, 340);
      }
    });
    const ro = new ResizeObserver(() => request());
    ro.observe(stage);
    request(true);

    return () => {
      unsub();
      ro.disconnect();
      cancelAnimationFrame(raf);
      clearTimeout(histTimer);
      clearTimeout(sheetTimer);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      geometryRef.current = () => null;
      useEditor.getState().setEngine(null);
      engine.dispose();
    };
  }, [attempt]);

  // ---------- pointer: pan, pinch, wheel, pick ----------
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ kind: 'pan'; x: number; y: number; px: number; py: number } | { kind: 'pinch'; d: number; zoom: number } | null>(null);

  const zoomAt = (newZoom: number, clientX: number, clientY: number) => {
    const g = geometryRef.current();
    if (!g) return;
    const r = canvasRef.current!.getBoundingClientRect();
    const cur = g.scale / g.dpr;
    newZoom = Math.min(16, Math.max(g.fitScale / g.dpr / 2, newZoom));
    const { view, setView } = useEditor.getState();
    const px = view.fit ? 0 : view.px, py = view.fit ? 0 : view.py;
    const mx = clientX - r.left - r.width / 2;
    const my = clientY - r.top - (g.cy / g.dpr - py);
    setView({ fit: false, zoom: newZoom, px: mx - ((mx - px) * newZoom) / cur, py: my - ((my - py) * newZoom) / cur });
  };

  /** Click position as source-image coordinates, or null outside the photo. */
  const toSource = (clientX: number, clientY: number): [number, number] | null => {
    if (!geo) return null;
    const r = stageRef.current!.getBoundingClientRect();
    const u = (clientX - r.left - geo.left) / geo.width, v = (clientY - r.top - geo.top) / geo.height;
    if (u < 0 || v < 0 || u > 1 || v > 1) return null;
    const s = useEditor.getState();
    return outToSource([u, v], s.recipe, s.source!.width, s.source!.height, geo.uncropped);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      if (!useEditor.getState().image || useEditor.getState().tool === 'crop') return;
      e.preventDefault();
      const g = geometryRef.current();
      if (!g) return;
      zoomAt((g.scale / g.dpr) * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  });

  const setFit = () => useEditor.getState().setView({ fit: true, px: 0, py: 0 });
  const setOne = () => {
    const r = canvasRef.current!.getBoundingClientRect();
    zoomAt(1, r.left + r.width / 2, r.top + r.height / 2);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && (t as HTMLInputElement).type !== 'range') || document.querySelector('dialog[open], [data-app-modal]')) return;
      if (e.key.toLowerCase() === 'f') setFit();
      if (e.key === '1') setOne();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const onPick = (e: React.PointerEvent) => {
    const p = toSource(e.clientX, e.clientY);
    if (!p) return;
    const s = useEditor.getState();
    const mask = s.tool === 'mask' ? s.recipe.masks.find((m) => m.id === s.activeMask) : undefined;
    if (mask && mask.range.kind === 'color' && s.source) {
      // sample the original color under the click for the color range
      const sd = s.source.sample, x = Math.round(p[0] * (sd.width - 1)), y = Math.round(p[1] * (sd.height - 1));
      const i = (y * sd.width + x) * 4;
      const [r, g, b] = [sd.data[i] / 255, sd.data[i + 1] / 255, sd.data[i + 2] / 255];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
      let h = 0;
      if (d > 1e-5) h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      s.live((rec) => { const m = rec.masks.find((x) => x.id === mask.id); if (m) m.range.hue = Math.round(h * 60); });
      s.commit('Pick range color');
      s.setPicking(false);
      return;
    }
    pickWhiteBalance(p[0], p[1]);
  };

  const interactiveTool = tool === 'crop' || tool === 'heal' || tool === 'mask';

  return (
    <main ref={stageRef} className={`stage ${picking ? 'is-picking' : ''} ${tool !== 'none' ? `tool-${tool}` : ''}`}>
      <canvas
        key={attempt}
        ref={canvasRef}
        className={error ? undefined : 'view'}
        hidden={!!error}
        aria-label="Photo preview. Scroll or pinch to zoom, drag to pan, double-click to toggle fit and 100%."
        onPointerDown={(e) => {
          const s = useEditor.getState();
          if (!s.image) return;
          if (s.picking) { onPick(e); return; }
          canvasRef.current!.setPointerCapture(e.pointerId);
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const g = geometryRef.current();
          if (pointers.current.size === 2 && g) {
            const [a, b] = [...pointers.current.values()];
            gesture.current = { kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), zoom: g.scale / g.dpr };
          } else {
            gesture.current = { kind: 'pan', x: e.clientX, y: e.clientY, px: s.view.px, py: s.view.py };
          }
        }}
        onPointerMove={(e) => {
          if (!pointers.current.has(e.pointerId)) return;
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const gs = gesture.current;
          if (gs?.kind === 'pinch' && pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            zoomAt(gs.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / gs.d), (a.x + b.x) / 2, (a.y + b.y) / 2);
          } else if (gs?.kind === 'pan') {
            const dx = e.clientX - gs.x, dy = e.clientY - gs.y;
            const s = useEditor.getState();
            if (s.view.fit && Math.hypot(dx, dy) < 4) return;
            const g = geometryRef.current();
            const zoom = s.view.fit && g ? g.scale / g.dpr : s.view.zoom;
            s.setView({ fit: false, zoom, px: gs.px + dx, py: gs.py + dy });
            canvasRef.current!.classList.add('is-panning');
          }
        }}
        onPointerUp={(e) => {
          pointers.current.delete(e.pointerId);
          if (pointers.current.size < 2 && gesture.current?.kind === 'pinch') gesture.current = null;
          if (!pointers.current.size) { gesture.current = null; canvasRef.current!.classList.remove('is-panning'); }
        }}
        onPointerCancel={(e) => { pointers.current.delete(e.pointerId); gesture.current = null; }}
        onDoubleClick={(e) => {
          const s = useEditor.getState();
          if (!s.image || s.picking || s.tool === 'crop') return;
          if (s.view.fit) zoomAt(1, e.clientX, e.clientY); else setFit();
        }}
      />

      {basicMode && !error && <div className="basic-mode-note" role="status">
        <strong>Basic mode</strong>
        <span>This browser has no graphics acceleration, so Develop runs on the processor. {BASIC_MODE_NOTE}</span>
      </div>}
      {error ? <div className="empty"><div className="empty-card">
        <h1>{error.interrupted ? 'Graphics connection lost' : 'Studio couldn’t start graphics'}</h1>
        <p>{error.interrupted
          ? 'Retry graphics to continue editing this photo.'
          : 'Studio needs WebGL 2. If you opened ChromaLab inside another app, try opening the page directly in your browser.'}</p>
        <div className="empty-actions">
          <button type="button" className="btn btn-primary" onClick={() => { setError(null); setAttempt((value) => value + 1); }}>Retry graphics</button>
          <Link className="btn btn-secondary" href="/tools">Use browser tools</Link>
        </div>
        <details><summary>Graphics details</summary><p className="muted mono">{error.detail}</p></details>
      </div></div> : <>
      {hasImage && geo && compare === 'split' && tool !== 'crop' && <SplitDivider geo={geo} />}
      {hasImage && geo && compare === 'side' && tool !== 'crop' && <>
        <span className="split-tag" style={{ left: 12 }}>Before</span>
        <span className="split-tag" style={{ right: 12 }}>After</span>
      </>}
      {hasImage && geo && interactiveTool && !picking && (
        <div className="overlay-layer">
          {tool === 'crop' && <CropOverlay geo={geo} />}
          {tool === 'heal' && <SpotOverlay geo={geo} toSource={toSource} />}
          {tool === 'mask' && <MaskOverlay geo={geo} toSource={toSource} />}
        </div>
      )}
      {holding && <div className="hold-tag">Original</div>}
      {!hasImage && empty}
      {overlay}

      {hasImage && (
        <div className="stage-bar">
          <button type="button" className="chip" aria-pressed={fit} onClick={setFit}>Fit</button>
          <button type="button" className="chip" onClick={setOne}>100%</button>
          <span className="zoom-val mono" aria-live="off">{zoomLabel}</span>
        </div>
      )}
      </>}
    </main>
  );
}

function SplitDivider({ geo }: { geo: Geo }) {
  const x = useEditor((s) => s.split.x);
  const left = geo.left + x * geo.width;
  const drag = (clientX: number, el: HTMLElement) => {
    const r = el.parentElement!.parentElement!.getBoundingClientRect();
    useEditor.getState().setSplit({ x: Math.min(1, Math.max(0, (clientX - r.left - geo.left) / geo.width)) });
  };
  return (
    <div className="split" style={{ ['--x' as string]: `${left}px` }}>
      <div className="split-line" />
      <button type="button" className="split-knob" aria-label="Move the before and after divider. Use the arrow keys"
        onPointerDown={(e) => (e.target as HTMLElement).setPointerCapture(e.pointerId)}
        onPointerMove={(e) => { if ((e.target as HTMLElement).hasPointerCapture(e.pointerId)) drag(e.clientX, e.target as HTMLElement); }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          useEditor.getState().setSplit({ x: Math.min(1, Math.max(0, x + (e.key === 'ArrowRight' ? 0.02 : -0.02))) });
        }} />
      <span className="split-tag split-tag-l">Before</span>
      <span className="split-tag split-tag-r">After</span>
    </div>
  );
}

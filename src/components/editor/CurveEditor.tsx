'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { evalCurve, type Curve, type CurveChannel } from '@/lib/engine/curves';
import type { Histogram } from '@/lib/engine/engine';

const COLOR: Record<CurveChannel, string> = { rgb: '#e6e6e6', r: '#e06c6c', g: '#6cc07a', b: '#6c9ae0' };
const MIN_GAP = 0.01;

type Props = {
  points: Curve;
  channel: CurveChannel;
  histogram: Histogram | null;
  onChange: (pts: Curve) => void;
  onCommit: () => void;
};

export function CurveEditor({ points, channel, histogram, onChange, onCommit }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [sel, setSel] = useState(-1);
  const drag = useRef<{ index: number; moved: boolean } | null>(null);
  const [removing, setRemoving] = useState(false);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.clientWidth;
    if (!w) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(w * dpr); }
    const g = canvas.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, w);

    if (histogram) {
      const src = channel === 'rgb' ? histogram.l : histogram[channel];
      let mx = 1;
      for (let i = 2; i < 254; i++) mx = Math.max(mx, src[i]);
      g.fillStyle = 'rgba(237,237,237,0.06)';
      g.beginPath(); g.moveTo(0, w);
      for (let i = 0; i < 256; i++) g.lineTo((i / 255) * w, w - Math.min(1, src[i] / mx) * w * 0.9);
      g.lineTo(w, w); g.closePath(); g.fill();
    }
    g.strokeStyle = 'rgba(237,237,237,0.07)'; g.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const p = Math.round((i / 4) * w) + 0.5;
      g.beginPath(); g.moveTo(p, 0); g.lineTo(p, w); g.moveTo(0, p); g.lineTo(w, p); g.stroke();
    }
    g.strokeStyle = 'rgba(237,237,237,0.12)';
    g.beginPath(); g.moveTo(0, w); g.lineTo(w, 0); g.stroke();

    const f = evalCurve(points);
    g.strokeStyle = COLOR[channel]; g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 0; i <= w; i++) { const y = (1 - Math.min(1, Math.max(0, f(i / w)))) * w; if (i) g.lineTo(i, y); else g.moveTo(i, y); }
    g.stroke();

    points.forEach(([x, y], i) => {
      g.beginPath(); g.arc(x * w, (1 - y) * w, i === sel ? 5 : 4, 0, Math.PI * 2);
      g.fillStyle = i === sel ? (removing ? '#e5484d' : COLOR[channel]) : '#151516';
      g.fill(); g.strokeStyle = COLOR[channel]; g.lineWidth = 1.5; g.stroke();
    });
  }, [points, channel, histogram, sel, removing]);

  useEffect(() => { draw(); }, [draw]);
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [draw]);

  const fromEvent = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = canvasRef.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height))];
  };
  const isOutside = (e: { clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return e.clientY - r.top < -24 || e.clientY - r.bottom > 24;
  };

  const move = (list: Curve, i: number, x: number, y: number): Curve => {
    const next = list.map((p) => [...p] as [number, number]);
    const last = next.length - 1;
    if (i === 0) x = Math.min(x, next[1][0] - MIN_GAP);
    else if (i === last) x = Math.max(x, next[last - 1][0] + MIN_GAP);
    else x = Math.min(next[i + 1][0] - MIN_GAP, Math.max(next[i - 1][0] + MIN_GAP, x));
    next[i] = [x, y];
    return next;
  };

  const sp = points[sel];

  return (
    <div className="curve">
      <canvas
        ref={canvasRef}
        className="curve-canvas"
        tabIndex={0}
        role="application"
        aria-label="Tone curve. Click to add a point and drag to move it. [ and ] select points, arrow keys nudge, Delete removes."
        onPointerDown={(e) => {
          const [x, y] = fromEvent(e);
          const r = canvasRef.current!.getBoundingClientRect();
          const hit = (e.pointerType === 'touch' ? 18 : 10) / r.width;
          let idx = points.findIndex((p) => Math.hypot(p[0] - x, p[1] - y) < hit);
          let list = points;
          if (idx < 0) {
            if (points.some((p) => Math.abs(p[0] - x) < 0.02) || points.length >= 16) return;
            const fy = evalCurve(points)(x);
            const ny = Math.abs(fy - y) < 0.08 ? fy : y;
            list = [...points.map((p) => [...p] as [number, number]), [x, ny] as [number, number]].sort((a, b) => a[0] - b[0]);
            idx = list.findIndex((p) => p[0] === x);
            onChange(list);
          }
          setSel(idx);
          drag.current = { index: idx, moved: false };
          canvasRef.current!.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const [x, y] = fromEvent(e);
          d.moved = true;
          const inner = d.index > 0 && d.index < points.length - 1;
          setRemoving(inner && isOutside(e));
          onChange(move(points, d.index, x, y));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d) return;
          if (d.index > 0 && d.index < points.length - 1 && isOutside(e)) {
            onChange(points.filter((_, i) => i !== d.index));
            setSel(-1);
          }
          setRemoving(false);
          onCommit();
        }}
        onPointerCancel={() => { drag.current = null; setRemoving(false); onCommit(); }}
        onDoubleClick={(e) => {
          const [x, y] = fromEvent(e);
          const i = points.findIndex((p) => Math.hypot(p[0] - x, p[1] - y) < 0.04);
          if (i > 0 && i < points.length - 1) { onChange(points.filter((_, j) => j !== i)); setSel(-1); onCommit(); }
        }}
        onKeyDown={(e) => {
          const s = sel < 0 ? 0 : sel;
          const d = e.shiftKey ? 0.04 : 0.01;
          const moves: Record<string, [number, number]> = { ArrowUp: [0, d], ArrowDown: [0, -d], ArrowLeft: [-d, 0], ArrowRight: [d, 0] };
          if (moves[e.key]) {
            e.preventDefault();
            const [dx, dy] = moves[e.key];
            const p = points[s];
            setSel(s);
            onChange(move(points, s, p[0] + dx, Math.min(1, Math.max(0, p[1] + dy))));
            onCommit();
          } else if ((e.key === 'Delete' || e.key === 'Backspace') && s > 0 && s < points.length - 1) {
            e.preventDefault();
            onChange(points.filter((_, i) => i !== s));
            setSel(Math.max(0, s - 1));
            onCommit();
          } else if (e.key === '[' || e.key === ']') {
            setSel(Math.max(0, Math.min(points.length - 1, s + (e.key === ']' ? 1 : -1))));
          }
        }}
      />
      <span className="curve-readout mono" aria-live="polite">{sp ? `${Math.round(sp[0] * 255)} → ${Math.round(sp[1] * 255)}` : ''}</span>
    </div>
  );
}

'use client';

import { useEffect, useRef } from 'react';
import type { Histogram } from '@/lib/engine/engine';
import { useEditor } from '@/store/editor';

export function drawHistogram(canvas: HTMLCanvasElement, hist: Histogram | null) {
  const w = canvas.clientWidth, hh = canvas.clientHeight;
  if (!w) return;
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr); }
  const g = canvas.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, hh);
  g.strokeStyle = 'rgba(237,237,237,0.05)';
  for (let i = 1; i < 4; i++) { const x = Math.round((i / 4) * w) + 0.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, hh); g.stroke(); }
  if (!hist) return;
  let mx = 1;
  for (const ch of [hist.r, hist.g, hist.b]) for (let i = 1; i < 255; i++) mx = Math.max(mx, ch[i]);
  const path = (ch: Uint32Array) => {
    g.beginPath(); g.moveTo(0, hh);
    for (let i = 0; i < 256; i++) g.lineTo((i / 255) * w, hh - Math.min(1, Math.sqrt(ch[i] / mx)) * (hh - 4));
    g.lineTo(w, hh); g.closePath();
  };
  g.globalCompositeOperation = 'lighter';
  ([[hist.r, 'rgba(214,82,82,0.55)'], [hist.g, 'rgba(82,180,104,0.55)'], [hist.b, 'rgba(82,128,214,0.6)']] as const).forEach(([ch, col]) => { path(ch); g.fillStyle = col; g.fill(); });
  g.globalCompositeOperation = 'source-over';
}

export function HistogramView() {
  const hist = useEditor((s) => s.histogram);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    drawHistogram(c, hist);
  }, [hist]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ro = new ResizeObserver(() => drawHistogram(c, useEditor.getState().histogram));
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  const lo = hist ? hist.clipLo * 100 : 0, hi = hist ? hist.clipHi * 100 : 0;
  return (
    <div className="hist">
      <canvas ref={ref} className="hist-canvas" role="img" aria-label={`Histogram. ${lo.toFixed(1)}% of pixels clipped to black, ${hi.toFixed(1)}% clipped to white`} />
      <div className="hist-meta mono">
        <span className={lo > 0.5 ? 'is-warn' : ''}>Black clip {lo.toFixed(1)}%</span>
        <span className={hi > 0.5 ? 'is-warn' : ''}>White clip {hi.toFixed(1)}%</span>
      </div>
    </div>
  );
}

'use client';

import { useEffect, useRef } from 'react';
import { useEditor, usePrefs, type ScopeKind } from '@/store/editor';
import { drawHistogram } from './HistogramView';
import { Segmented } from '@/components/ui/Segmented';

type Shot = NonNullable<ReturnType<typeof useEditor.getState>['histogram']>;

function prep(canvas: HTMLCanvasElement) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const g = canvas.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}

/** Luma per column, plotted as density: where tones sit across the frame. */
function drawWaveform(canvas: HTMLCanvasElement, s: Shot, parade: boolean) {
  const { g, w, h } = prep(canvas);
  const cols = parade ? 3 : 1;
  const colW = w / cols;
  const img = g.createImageData(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  const W = img.width, H = img.height;
  const acc = new Float32Array(W * H * 3);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const i = (y * s.w + x) * 4;
    const vals = parade ? [s.px[i], s.px[i + 1], s.px[i + 2]] : [0.2126 * s.px[i] + 0.7152 * s.px[i + 1] + 0.0722 * s.px[i + 2]];
    vals.forEach((v, c) => {
      const px = Math.min(W - 1, Math.floor((c * colW + (x / s.w) * colW)));
      const py = Math.min(H - 1, Math.floor((1 - v / 255) * (H - 1)));
      acc[(py * W + px) * 3 + (parade ? c : 0)] += 1;
      if (!parade) { acc[(py * W + px) * 3 + 1] += 1; acc[(py * W + px) * 3 + 2] += 1; }
    });
  }
  const k = 255 * (parade ? 0.35 : 0.25) * (W * H) / (s.w * s.h);
  for (let i = 0; i < W * H; i++) {
    img.data[i * 4] = Math.min(255, acc[i * 3] * k * (parade ? 1 : 0.9));
    img.data[i * 4 + 1] = Math.min(255, acc[i * 3 + 1] * k);
    img.data[i * 4 + 2] = Math.min(255, acc[i * 3 + 2] * k);
    img.data[i * 4 + 3] = 255;
  }
  const off = document.createElement('canvas');
  off.width = W; off.height = H;
  off.getContext('2d')!.putImageData(img, 0, 0);
  g.fillStyle = '#0c0c0d'; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter';
  g.drawImage(off, 0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  g.strokeStyle = 'rgba(237,237,237,0.08)';
  for (const t of [0.25, 0.5, 0.75]) { g.beginPath(); g.moveTo(0, h * t); g.lineTo(w, h * t); g.stroke(); }
  if (parade) for (const t of [1, 2]) { g.beginPath(); g.moveTo(colW * t, 0); g.lineTo(colW * t, h); g.stroke(); }
}

/** Chroma plotted on the Cb/Cr plane, with the skin tone line. */
function drawVectorscope(canvas: HTMLCanvasElement, s: Shot) {
  const { g, w, h } = prep(canvas);
  const size = Math.min(w, h) - 8, cx = w / 2, cy = h / 2, R = size / 2;
  g.fillStyle = '#0c0c0d'; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(237,237,237,0.1)';
  for (const r of [0.33, 0.66, 1]) { g.beginPath(); g.arc(cx, cy, R * r, 0, Math.PI * 2); g.stroke(); }
  // skin tone line, roughly 123° on a standard vectorscope
  const sk = (-123 * Math.PI) / 180;
  g.strokeStyle = 'rgba(224,168,74,0.45)';
  g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(sk) * R, cy + Math.sin(sk) * R); g.stroke();
  // primary targets
  const targets: [number, number, number, string][] = [[255, 0, 0, 'R'], [0, 255, 0, 'G'], [0, 0, 255, 'B'], [0, 255, 255, 'C'], [255, 0, 255, 'M'], [255, 255, 0, 'Y']];
  g.font = '500 10px system-ui, sans-serif'; g.fillStyle = 'rgba(237,237,237,0.35)';
  const uv = (r: number, gg: number, b: number) => {
    const y = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
    return [((b - y) / 255) * 0.9, ((r - y) / 255) * 0.9];
  };
  for (const [r, gg, b, l] of targets) { const [u, v] = uv(r, gg, b); g.fillText(l, cx + u * R - 3, cy - v * R + 3); }
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < s.px.length; i += 8) {
    const r = s.px[i], gg = s.px[i + 1], b = s.px[i + 2];
    const [u, v] = uv(r, gg, b);
    g.fillStyle = `rgba(${r},${gg},${b},0.35)`;
    g.fillRect(cx + u * R, cy - v * R, 1.2, 1.2);
  }
  g.globalCompositeOperation = 'source-over';
}

export function Scopes() {
  const shot = useEditor((s) => s.histogram);
  const scope = usePrefs((s) => s.scope);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const draw = () => {
      const s = useEditor.getState().histogram;
      const kind = usePrefs.getState().scope;
      if (kind === 'histogram' || !s) drawHistogram(c, s);
      else if (kind === 'vectorscope') drawVectorscope(c, s);
      else drawWaveform(c, s, kind === 'parade');
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [shot, scope]);

  const lo = shot ? shot.clipLo * 100 : 0, hi = shot ? shot.clipHi * 100 : 0;
  return (
    <div className="hist">
      <canvas ref={ref} className={`hist-canvas ${scope === 'vectorscope' ? 'is-square' : ''}`} role="img"
        aria-label={`${scope}. ${lo.toFixed(1)}% of pixels clipped to black, ${hi.toFixed(1)}% clipped to white`} />
      <div className="hist-row">
        <Segmented<ScopeKind> label="Scope" value={scope} onChange={usePrefs.getState().setScope} className="seg-xs"
          options={[{ value: 'histogram', label: 'Histogram' }, { value: 'waveform', label: 'Waveform' }, { value: 'parade', label: 'Parade' }, { value: 'vectorscope', label: 'Vector' }]} />
      </div>
      <div className="hist-meta mono">
        <span className={lo > 0.5 ? 'is-warn' : ''}>Black clip {lo.toFixed(1)}%</span>
        <span className={hi > 0.5 ? 'is-warn' : ''}>White clip {hi.toFixed(1)}%</span>
      </div>
    </div>
  );
}

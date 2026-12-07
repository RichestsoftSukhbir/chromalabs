'use client';

import { useEffect, useRef } from 'react';

type Props = {
  label: string;
  hue: number;
  sat: number;
  onChange: (v: { hue: number; sat: number }) => void;
  onCommit: () => void;
};

// Hue runs clockwise from 3 o'clock, matching the hue the engine applies.
export function ColorWheel({ label, hue, sat, onChange, onCommit }: Props) {
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useRef(false);

  useEffect(() => {
    const el = surface.current, c = canvas.current;
    if (!el || !c) return;
    const paint = () => {
      const w = el.clientWidth;
      if (!w) return;
      const dpr = window.devicePixelRatio || 1;
      c.width = c.height = Math.round(w * dpr);
      const g = c.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const r = w / 2;
      g.save();
      g.beginPath(); g.arc(r, r, r - 1, 0, Math.PI * 2); g.clip();
      if (typeof g.createConicGradient === 'function') {
        const cg = g.createConicGradient(0, r, r);
        for (let i = 0; i <= 12; i++) cg.addColorStop(i / 12, `hsl(${i * 30} 55% 50%)`);
        g.fillStyle = cg;
      } else {
        g.fillStyle = '#555';
      }
      g.fillRect(0, 0, w, w);
      const rg = g.createRadialGradient(r, r, 0, r, r, r);
      rg.addColorStop(0, 'rgba(38,38,40,1)'); rg.addColorStop(1, 'rgba(38,38,40,0)');
      g.fillStyle = rg; g.fillRect(0, 0, w, w);
      g.fillStyle = 'rgba(15,15,16,0.35)'; g.fillRect(0, 0, w, w);
      g.restore();
      g.strokeStyle = 'rgba(237,237,237,0.1)';
      g.beginPath(); g.moveTo(r, 4); g.lineTo(r, w - 4); g.moveTo(4, r); g.lineTo(w - 4, r); g.stroke();
    };
    paint();
    const ro = new ResizeObserver(paint);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pick = (e: React.PointerEvent) => {
    const r = surface.current!.getBoundingClientRect(), c = r.width / 2;
    const dx = e.clientX - r.left - c, dy = e.clientY - r.top - c;
    const s = Math.round(Math.min(1, Math.hypot(dx, dy) / (c - 6)) * 100);
    const h = e.shiftKey ? hue : Math.round(((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360);
    onChange({ hue: h, sat: s });
  };

  const a = (hue / 180) * Math.PI;
  const pos = `calc(50% + ${Math.cos(a) * sat / 100} * (50% - 6px))`;
  const posY = `calc(50% + ${Math.sin(a) * sat / 100} * (50% - 6px))`;

  return (
    <div className={`wheel ${sat > 0 ? 'is-changed' : ''}`}>
      <div
        ref={surface}
        className="wheel-surface"
        role="group"
        aria-label={`${label} wheel`}
        onPointerDown={(e) => { active.current = true; surface.current!.setPointerCapture(e.pointerId); pick(e); }}
        onPointerMove={(e) => { if (active.current) pick(e); }}
        onPointerUp={() => { if (active.current) { active.current = false; onCommit(); } }}
        onPointerCancel={() => { active.current = false; onCommit(); }}
        onDoubleClick={() => { onChange({ hue, sat: 0 }); onCommit(); }}
      >
        <canvas ref={canvas} className="wheel-canvas" aria-hidden="true" />
        <div className="wheel-puck" style={{ left: pos, top: posY }} />
      </div>
      <input className="sr-only" type="range" min={0} max={359} value={hue} aria-label={`${label} hue`}
        onChange={(e) => onChange({ hue: +e.target.value, sat })} onKeyUp={onCommit} />
      <input className="sr-only" type="range" min={0} max={100} value={sat} aria-label={`${label} amount`}
        onChange={(e) => onChange({ hue, sat: +e.target.value })} onKeyUp={onCommit} />
      <div className="wheel-head">
        <span className="wheel-label">{label}</span>
        <span className="wheel-meta mono">{sat ? `${hue}° · ${sat}` : '—'}</span>
      </div>
    </div>
  );
}

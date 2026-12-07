'use client';

// Small, self-contained explainers that run before the hands-on task.

import { useEffect, useRef, useState } from 'react';
import { Slider } from '@/components/ui/Slider';
import { evalCurve } from '@/lib/engine/curves';
import { HSL_BANDS } from '@/lib/recipe/recipe';
import { gradeOffset } from '@/lib/engine/engine';

function useCanvas(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    draw(g, w, h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const enc = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const rgb = (r: number, g: number, b: number) => `rgb(${Math.round(clamp(r) * 255)} ${Math.round(clamp(g) * 255)} ${Math.round(clamp(b) * 255)})`;

function HistogramSim() {
  const [ev, setEv] = useState(0);
  const ref = useCanvas((g, w, h) => {
    const bins = new Array(64).fill(0);
    // a fixed scene: a soft mix of dark foreground and bright sky
    for (let i = 0; i < 4000; i++) {
      const t = (i * 0.618034) % 1;
      const base = i % 3 === 0 ? 0.65 + 0.25 * Math.sin(t * 6.28) : 0.18 + 0.15 * Math.sin(t * 12.5);
      const v = enc(clamp(lin(clamp(base)) * 2 ** ev));
      bins[Math.min(63, Math.floor(v * 64))]++;
    }
    const mx = Math.max(...bins.slice(1, 63), 1);
    g.fillStyle = 'rgba(237,237,237,0.7)';
    bins.forEach((b, i) => { const bh = Math.min(1, b / mx) * (h - 18); g.fillRect((i / 64) * w, h - 14 - bh, w / 64 - 1, bh); });
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#000'); grad.addColorStop(1, '#fff');
    g.fillStyle = grad; g.fillRect(0, h - 10, w, 10);
    if (bins[63] > mx * 0.2) { g.fillStyle = '#e0a84a'; g.fillRect(w - 3, 0, 3, h - 14); }
    if (bins[0] > mx * 0.2) { g.fillStyle = '#e0a84a'; g.fillRect(0, 0, 3, h - 14); }
  }, [ev]);
  return (
    <div className="sim">
      <canvas ref={ref} className="sim-canvas" role="img" aria-label="Histogram of a sample scene responding to exposure" />
      <Slider label="Try exposure" value={ev} min={-3} max={3} step={0.1} digits={1} onChange={setEv} />
      <p className="sim-note">The whole shape slides sideways. An amber edge means tones are piling up against a wall and losing detail.</p>
    </div>
  );
}

function TemperatureSim() {
  const [temp, setTemp] = useState(40);
  const [tint, setTint] = useState(-20);
  const t = temp / 100, ti = tint / 100;
  let gain = [1 + 0.4 * t, 1 - 0.3 * ti, 1 - 0.4 * t];
  const y = 0.2126 * gain[0] + 0.7152 * gain[1] + 0.0722 * gain[2];
  gain = gain.map((x) => x / y);
  const greys = [0.2, 0.45, 0.7];
  return (
    <div className="sim">
      <div className="sim-swatches">
        {greys.map((v) => <span key={v} style={{ background: rgb(enc(lin(v) * gain[0]), enc(lin(v) * gain[1]), enc(lin(v) * gain[2])) }} />)}
      </div>
      <Slider label="Temp" value={temp} min={-100} max={100} onChange={setTemp} track="linear-gradient(90deg,#4a6fb0,#8a8a8a 50%,#c89a3c)" />
      <Slider label="Tint" value={tint} min={-100} max={100} onChange={setTint} track="linear-gradient(90deg,#4f9a5a,#8a8a8a 50%,#b2589e)" />
      <p className="sim-note">These three patches are grey in the scene. Bring both sliders to the point where they look colorless.</p>
    </div>
  );
}

function CurveSim() {
  const [k, setK] = useState(40);
  const a = k / 100 * 0.15;
  const f = evalCurve([[0, 0], [0.25, 0.25 - a], [0.75, 0.75 + a], [1, 1]]);
  const ref = useCanvas((g, w, h) => {
    const rows = h / 2 - 4;
    for (let x = 0; x < w; x++) {
      const v = x / (w - 1);
      g.fillStyle = rgb(v, v, v); g.fillRect(x, 0, 1, rows);
      const o = clamp(f(v));
      g.fillStyle = rgb(o, o, o); g.fillRect(x, rows + 8, 1, rows);
    }
  }, [k]);
  return (
    <div className="sim">
      <canvas ref={ref} className="sim-canvas" role="img" aria-label="A grey ramp before and after an S-curve" />
      <Slider label="S-curve strength" value={k} min={-100} max={100} onChange={setK} />
      <p className="sim-note">Top is the input ramp, bottom is the output. A positive S compresses the ends and stretches the middle, which reads as contrast.</p>
    </div>
  );
}

function HslSim() {
  const [shift, setShift] = useState(30);
  return (
    <div className="sim">
      <div className="sim-swatches sim-swatches-8">
        {HSL_BANDS.map((b, i) => <span key={b.id} role="img" aria-label={b.label} style={{ background: i === 3 ? `hsl(${120 + shift * 0.3} 45% 45%)` : b.swatch }} />)}
      </div>
      <Slider label="Green hue" value={shift} min={-100} max={100} onChange={setShift} track={`linear-gradient(90deg, ${HSL_BANDS[2].swatch}, ${HSL_BANDS[3].swatch} 50%, ${HSL_BANDS[4].swatch})`} />
      <p className="sim-note">Only the green swatch moves. Its neighbours, and anything grey, stay where they are.</p>
    </div>
  );
}

function WheelSim() {
  const [hue, setHue] = useState(195);
  const sh = gradeOffset(hue, 60), hi = gradeOffset((hue + 180) % 360, 50);
  const s = 0.25, h = 0.78;
  return (
    <div className="sim">
      <div className="sim-swatches">
        <span style={{ background: rgb(s + sh[0], s + sh[1], s + sh[2]) }} role="img" aria-label="Shadows" />
        <span style={{ background: rgb(0.5, 0.5, 0.5) }} role="img" aria-label="Midtones" />
        <span style={{ background: rgb(h + hi[0], h + hi[1], h + hi[2]) }} role="img" aria-label="Highlights" />
      </div>
      <Slider label="Shadow hue" value={hue} min={0} max={359} signed={false} onChange={setHue} track="linear-gradient(90deg,hsl(0 50% 50%),hsl(60 50% 50%),hsl(120 50% 50%),hsl(180 50% 50%),hsl(240 50% 50%),hsl(300 50% 50%),hsl(360 50% 50%))" />
      <p className="sim-note">The highlights take the opposite hue. Complementary pairs separate subject from background without looking garish.</p>
    </div>
  );
}

export function Simulator({ kind }: { kind: 'histogram' | 'temperature' | 'curve' | 'hsl' | 'wheels' }) {
  if (kind === 'histogram') return <HistogramSim />;
  if (kind === 'temperature') return <TemperatureSim />;
  if (kind === 'curve') return <CurveSim />;
  if (kind === 'hsl') return <HslSim />;
  return <WheelSim />;
}

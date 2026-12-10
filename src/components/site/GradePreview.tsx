'use client';

import { createEngine } from '@/lib/engine/create';
import Image from 'next/image';
import { ChevronsLeftRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Engine } from '@/lib/engine/engine';
import { getScene, loadScene } from '@/lib/scenes';
import { useWebGL2 } from '@/lib/use-client';
import { applyPartial, defaultRecipe, type DeepPartialRecipe } from '@/lib/recipe/recipe';

/** Renders the same recipe used by Studio, with the original available before WebGL initializes. */
export function GradePreview({ scene = 'red-rocks', recipe, label = 'Drag to compare before and after' }: { scene?: string; recipe: DeepPartialRecipe; label?: string }) {
  return <Comparison key={scene} scene={scene} recipe={recipe} label={label} />;
}

function Comparison({ scene, recipe, label }: { scene: string; recipe: DeepPartialRecipe; label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [split, setSplit] = useState(0.46);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const supported = useWebGL2();
  const splitRef = useRef(split);
  const active = useRef<{ engine: Engine; draw: () => void } | null>(null);
  const photo = getScene(scene);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !supported) return;
    let engine: Engine;
    try { engine = createEngine(c); } catch {
      const frame = requestAnimationFrame(() => setStatus('failed'));
      return () => cancelAnimationFrame(frame);
    }
    let observer: ResizeObserver | undefined;
    let alive = true;
    const draw = () => {
      if (!engine.width || !engine.height || !c.clientWidth || !c.clientHeight) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.round(c.clientWidth * dpr);
      const height = Math.round(c.clientHeight * dpr);
      if (c.width !== width) c.width = width;
      if (c.height !== height) c.height = height;
      const scale = Math.max(width / engine.width, height / engine.height);
      engine.draw({ scale, cx: width / 2, cy: height / 2 }, { split: splitRef.current });
    };
    active.current = { engine, draw };
    loadScene(scene).then((img) => {
      if (!alive) return;
      engine.setImage(img);
      draw();
      observer = new ResizeObserver(draw);
      observer.observe(c);
      setStatus('ready');
    }).catch(() => { if (alive) setStatus('failed'); });
    return () => { alive = false; active.current = null; observer?.disconnect(); engine.dispose(); };
  }, [scene, supported]);

  useEffect(() => {
    const preview = active.current;
    if (!preview) return;
    preview.engine.setRecipe(applyPartial(defaultRecipe(), recipe));
    preview.draw();
  }, [recipe, supported]);

  const ready = supported && status === 'ready';
  return (
    <div className="grade-preview relative aspect-[3/2] w-full overflow-hidden rounded-lg bg-panel focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring">
      {!ready && photo && <Image src={photo.src} alt={photo.name} fill sizes="(max-width: 900px) 100vw, 720px" className="object-cover" />}
      <canvas ref={canvasRef} className={`absolute inset-0 size-full ${ready ? '' : 'invisible'}`} aria-hidden="true" />
      {ready ? <>
        <div className="pointer-events-none absolute inset-y-0 w-px bg-white/90" style={{ left: `${split * 100}%` }} />
        <span className="pointer-events-none absolute left-3 top-3 rounded bg-black/75 px-2 py-0.5 text-xs text-white">Original</span>
        <span className="pointer-events-none absolute right-3 top-3 rounded bg-black/75 px-2 py-0.5 text-xs text-white">Graded</span>
        <input type="range" min={0} max={1} step={0.005} value={split} aria-label={label}
          onChange={(e) => { const value = e.currentTarget.valueAsNumber; splitRef.current = value; setSplit(value); active.current?.draw(); }}
          className="absolute inset-0 m-0 size-full cursor-ew-resize opacity-0" />
        <span className="pointer-events-none absolute top-1/2 grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-white/60 bg-black/70 text-white" style={{ left: `${split * 100}%` }} aria-hidden="true"><ChevronsLeftRight size={16} /></span>
      </> : <span className="absolute left-3 top-3 rounded bg-black/75 px-2 py-0.5 text-xs text-white">{!supported || status === 'failed' ? 'Original photo · live preview unavailable' : 'Original photo'}</span>}
    </div>
  );
}

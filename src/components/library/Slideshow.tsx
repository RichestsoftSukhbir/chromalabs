'use client';

import { createEngine } from '@/lib/engine/create';
import { useEffect, useRef, useState } from 'react';
import { FieldSelect } from '@/components/ui/FieldSelect';
import { Icon } from '@/components/ui/Icon';
import { Engine } from '@/lib/engine/engine';
import { loadSource } from '@/lib/editor-actions';
import { normalize } from '@/lib/recipe/recipe';
import type { ProjectRecord } from '@/lib/storage';

/** Full-screen slideshow of graded photos, rendered at screen size. */
export function Slideshow({ items, onClose }: { items: ProjectRecord[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [seconds, setSeconds] = useState(4);
  const [frames, setFrames] = useState<Record<string, string>>({});
  const engine = useRef<Engine | null>(null);

  useEffect(() => {
    engine.current = createEngine(document.createElement('canvas'));
    ref.current?.requestFullscreen?.().catch(() => undefined);
    return () => { engine.current?.dispose(); if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined); };
  }, []);

  // render the current and next slide
  useEffect(() => {
    let alive = true;
    (async () => {
      for (const k of [i, (i + 1) % items.length]) {
        const p = items[k];
        if (!p || frames[p.id] || !engine.current) continue;
        try {
          const { image } = await loadSource(p);
          const e = engine.current;
          e.setImage(image);
          e.setRecipe(normalize(p.recipe));
          const edge = Math.min(2560, Math.max(window.innerWidth, window.innerHeight) * (window.devicePixelRatio || 1));
          const { px, w, h } = e.renderSmall(edge);
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer), w, h), 0, 0);
          const url = c.toDataURL('image/jpeg', 0.92);
          if (alive) setFrames((f) => ({ ...f, [p.id]: url }));
        } catch { /* skip unreadable photos */ }
      }
    })();
    return () => { alive = false; };
  }, [i, items, frames]);

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => setI((x) => (x + 1) % items.length), seconds * 1000);
    return () => clearTimeout(t);
  }, [i, playing, seconds, items.length]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target instanceof HTMLElement && e.target.closest('[role="combobox"], [role="listbox"]'))) return;
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') setI((x) => (x + 1) % items.length);
      else if (e.key === 'ArrowLeft') setI((x) => (x - 1 + items.length) % items.length);
      else if (e.key === ' ') { e.preventDefault(); setPlaying((p) => !p); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [items.length, onClose]);

  const p = items[i];
  return (
    <div ref={ref} className="slideshow" role="dialog" aria-label="Slideshow">
      {items.map((it, k) => frames[it.id] && (
        // eslint-disable-next-line @next/next/no-img-element -- rendered locally
        <img key={it.id} src={frames[it.id]} alt={it.name} className={k === i ? 'is-on' : ''} />
      ))}
      {!frames[p?.id] && <p className="slide-loading">Rendering</p>}
      <div className="slide-bar">
        <button type="button" className="icon-btn" aria-label="Previous" onClick={() => setI((x) => (x - 1 + items.length) % items.length)}><Icon name="caretLeft" /></button>
        <button type="button" className="icon-btn" aria-label={playing ? 'Pause' : 'Play'} onClick={() => setPlaying(!playing)}><Icon name={playing ? 'pause' : 'play'} /></button>
        <button type="button" className="icon-btn" aria-label="Next" onClick={() => setI((x) => (x + 1) % items.length)}><Icon name="caretRight" /></button>
        <span className="mono">{i + 1} / {items.length} · {p?.name}</span>
        <label className="sr-only" htmlFor="slide-s">Seconds per slide</label>
        <FieldSelect id="slide-s" label="Seconds per slide" value={String(seconds)} onChange={(value) => setSeconds(Number(value))}
          options={[2, 3, 4, 6, 8, 12].map((duration) => ({ value: String(duration), label: `${duration}s` }))} />
        <button type="button" className="icon-btn" aria-label="Close slideshow" onClick={onClose}><Icon name="x" /></button>
      </div>
    </div>
  );
}

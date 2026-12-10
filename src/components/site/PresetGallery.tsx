'use client';

import { createEngine } from '@/lib/engine/create';
import Link from 'next/link';
import { LockKeyhole } from 'lucide-react';
import { FieldSelect } from '@/components/ui/FieldSelect';
import { useEffect, useRef, useState } from 'react';
import { Engine, type ImageSource } from '@/lib/engine/engine';
import { loadScene, SCENES } from '@/lib/scenes';
import { PREMIUM_PRESETS, STARTER_PRESETS, type Preset } from '@/lib/recipe/presets';
import { applyPartial, defaultRecipe } from '@/lib/recipe/recipe';
import { summarize } from '@/lib/recipe/explain';
import { useLibrary } from '@/store/library';
import { decodeFile, validateFile } from '@/lib/editor-actions';
import { useHydrated, useWebGL2 } from '@/lib/use-client';

type Source = { id: string; label: string };

export function PresetGallery() {
  const hydrated = useHydrated();
  const supported = useWebGL2();
  const userPresets = useLibrary((s) => s.presets);
  const [sourceId, setSourceId] = useState(SCENES[0].id);
  const [own, setOwn] = useState<{ image: ImageSource; name: string } | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [premiumAccess, setPremiumAccess] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const presets: Preset[] = [...STARTER_PRESETS, ...PREMIUM_PRESETS, ...(hydrated ? userPresets : [])];

  useEffect(() => {
    fetch('/api/razorpay/access', { cache: 'no-store' }).then((response) => response.json() as Promise<{ active?: boolean }>).then((result) => setPremiumAccess(!!result.active)).catch(() => setPremiumAccess(false));
  }, []);

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    (async () => {
      const image = sourceId === 'own' && own ? own.image : await loadScene(sourceId).catch(() => null);
      if (!image || cancelled) return;
      let engine: Engine;
      try { engine = createEngine(document.createElement('canvas')); } catch { return; }
      try {
        engine.setImage(image);
        const c = document.createElement('canvas');
        const out: Record<string, string> = {};
        for (const p of presets) {
          engine.setRecipe(applyPartial(defaultRecipe(), p.recipe));
          const { px, w, h } = engine.renderSmall(560);
          c.width = w; c.height = h;
          c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer), w, h), 0, 0);
          out[p.id] = c.toDataURL('image/jpeg', 0.85);
        }
        if (!cancelled) setThumbs(out);
      } finally {
        engine.dispose();
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- presets is derived from the listed inputs
  }, [sourceId, own, hydrated, userPresets.length, supported]);

  const sources: Source[] = [...SCENES.map((s) => ({ id: s.id, label: s.name })), ...(own ? [{ id: 'own', label: 'Your photo' }] : [])];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-3 text-[13px] text-fg-2">
          <label htmlFor="preset-preview-source" className="whitespace-nowrap">Preview on</label>
          <FieldSelect id="preset-preview-source" label="Preview photo" value={sourceId} onChange={setSourceId}
            options={sources.map(({ id, label }) => ({ value: id, label }))} />
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()}>Preview on your photo</button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const err = validateFile(f);
          if (err) { setMessage(err); return; }
          try {
            const bmp = await decodeFile(f);
            const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
            const small = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * k), resizeHeight: Math.round(bmp.height * k), resizeQuality: 'high' });
            setOwn({ image: small, name: f.name }); setSourceId('own'); setMessage('');
          } catch { setMessage('That image could not be decoded'); }
        }} />
        {(message || !supported) && <span className="text-[13px] text-warn">{message || 'Previews need WebGL 2'}</span>}
        <span className="text-[13px] text-fg-3">{sourceId === 'own' ? 'Your photo stays in this tab and is not uploaded' : ''}</span>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {presets.map((p) => (
          <li key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-panel">
            <div className="relative aspect-[3/2] bg-raised">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {thumbs[p.id] && <img src={thumbs[p.id]} alt={`${p.name} applied`} className="absolute inset-0 size-full object-cover" />}
            </div>
            <div className="flex flex-1 flex-col gap-2 p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-[15px] font-medium">{p.name}</h3>
                <span className="flex items-center gap-1 text-[12px] text-fg-3">{p.collection === 'starter' ? 'Starter' : p.collection === 'premium' ? <><LockKeyhole size={12} /> Pro</> : p.collection === 'imported' ? 'Imported' : 'Yours'}</span>
              </div>
              <p className="text-[13px] leading-[20px] text-fg-2">{p.note}</p>
              <p className="mono text-[11px] leading-[16px] text-fg-3">{summarize(applyPartial(defaultRecipe(), p.recipe), 3)}</p>
              <div className="mt-auto pt-2">
                {p.collection === 'premium' && !premiumAccess ? <Link className="btn btn-secondary btn-sm" href="/pricing">Unlock Pro presets</Link> : <Link className="btn btn-secondary btn-sm" href={`/editor?scene=${sourceId === 'own' ? SCENES[0].id : sourceId}&preset=${p.id}`}>Open in studio</Link>}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

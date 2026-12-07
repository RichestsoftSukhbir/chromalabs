'use client';

import { CheckField } from '@/components/ui/CheckField';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { ExportProfile } from '@/lib/billing/export-profiles';
import { FieldSelect } from '@/components/ui/FieldSelect';
import { Icon } from '@/components/ui/Icon';
import { Segmented } from '@/components/ui/Segmented';
import { Slider } from '@/components/ui/Slider';
import { toast } from '@/components/ui/Toast';
import { useEditor } from '@/store/editor';
import { download, slug } from '@/lib/editor-actions';
import { EXT, defaultExportOptions, exportDims, exportWithEngine, fileNameFrom, type ExportFormat, type ExportOptions, type Position, type SizeMode } from '@/lib/export';

const SIZE_MODES: { value: SizeMode; label: string }[] = [
  { value: 'original', label: 'Original size' }, { value: 'long', label: 'Long edge' },
  { value: 'short', label: 'Short edge' }, { value: 'width', label: 'Width' },
  { value: 'height', label: 'Height' }, { value: 'percent', label: 'Percentage' },
];
const POSITIONS: { value: Position; label: string }[] = [
  { value: 'tl', label: 'Top left' }, { value: 'tc', label: 'Top centre' }, { value: 'tr', label: 'Top right' },
  { value: 'ml', label: 'Middle left' }, { value: 'mc', label: 'Centre' }, { value: 'mr', label: 'Middle right' },
  { value: 'bl', label: 'Bottom left' }, { value: 'bc', label: 'Bottom centre' }, { value: 'br', label: 'Bottom right' },
];

const PREF = 'chromalab.export';
export const loadExportPrefs = (): ExportOptions => {
  try { return { ...defaultExportOptions(), ...JSON.parse(localStorage.getItem(PREF) || '{}') }; } catch { return defaultExportOptions(); }
};
const saveExportPrefs = (o: ExportOptions) => { try { localStorage.setItem(PREF, JSON.stringify(o)); } catch {} };

const avifSupported = () => {
  try { const c = document.createElement('canvas'); c.width = c.height = 1; return c.toDataURL('image/avif').startsWith('data:image/avif'); } catch { return false; }
};

/** Format, size, sharpening, watermark and metadata controls, shared by single and batch export. */
export function ExportOptionsForm({ opts, set, dims, batch }: { opts: ExportOptions; set: (o: ExportOptions) => void; dims?: [number, number]; batch?: boolean }) {
  const [avif] = useState(avifSupported);
  const up = (p: Partial<ExportOptions>) => set({ ...opts, ...p });
  const formats: { value: ExportFormat; label: string }[] = [
    { value: 'jpeg', label: 'JPEG' }, { value: 'png', label: 'PNG' }, { value: 'webp', label: 'WebP' },
    ...(avif ? [{ value: 'avif' as ExportFormat, label: 'AVIF' }] : []), { value: 'tiff', label: 'TIFF' },
  ];
  return (
    <>
      <ExportProfiles current={opts} apply={up} />
      <div className="field">
        <label htmlFor="ex-name">{batch ? 'File names' : 'File name'}</label>
        <input id="ex-name" className="input" spellCheck={false} value={opts.fileName} onChange={(e) => up({ fileName: e.target.value })} />
        <span className="field-hint">Use {'{name}'} for the photo name, {'{n}'} for a sequence number and {'{date}'} for today.</span>
      </div>
      <div className="field">
        <span className="field-label">Format</span>
        <Segmented<ExportFormat> label="Format" value={opts.format} onChange={(format) => up({ format })} options={formats} />
      </div>
      {(opts.format === 'jpeg' || opts.format === 'webp' || opts.format === 'avif') && (
        <Slider label="Quality" value={opts.quality} min={40} max={100} def={92} track="start" signed={false} onChange={(quality) => up({ quality })} />
      )}
      <div className="field">
        <span className="field-label">Size</span>
        <div className="row-2">
          <label className="sr-only" htmlFor="ex-size">Resize by</label>
          <FieldSelect id="ex-size" label="Resize by" value={opts.size} onChange={(size) => up({ size })} options={SIZE_MODES} />
          {opts.size !== 'original' && <>
            <label className="sr-only" htmlFor="ex-size-v">Size value</label>
            <input id="ex-size-v" className="input mono input-num" inputMode="numeric" value={opts.sizeValue} onChange={(e) => up({ sizeValue: parseInt(e.target.value.replace(/\D/g, ''), 10) || 0 })} />
            <span className="muted">{opts.size === 'percent' ? '%' : 'px'}</span>
          </>}
        </div>
      </div>
      <div className="field">
        <span className="field-label">Output sharpening</span>
        <div className="row-2">
          <Segmented label="Sharpen for" value={opts.sharpen} onChange={(sharpen) => up({ sharpen })} className="seg-xs"
            options={[{ value: 'none', label: 'None' }, { value: 'screen', label: 'Screen' }, { value: 'print', label: 'Print' }]} />
          {opts.sharpen !== 'none' && (
            <Segmented label="Sharpening amount" value={opts.sharpenAmount} onChange={(sharpenAmount) => up({ sharpenAmount })} className="seg-xs"
              options={[{ value: 'low', label: 'Low' }, { value: 'standard', label: 'Std' }, { value: 'high', label: 'High' }]} />
          )}
        </div>
      </div>
      <div className="field">
        <CheckField label="Watermark" checked={opts.watermark.enabled} onChange={(enabled) => up({ watermark: { ...opts.watermark, enabled } })} />
        {opts.watermark.enabled && <>
          <input className="input" aria-label="Watermark text" value={opts.watermark.text} onChange={(e) => up({ watermark: { ...opts.watermark, text: e.target.value } })} />
          <div className="row-2">
            <label className="sr-only" htmlFor="wm-pos">Watermark position</label>
            <FieldSelect id="wm-pos" label="Watermark position" value={opts.watermark.position} onChange={(position) => up({ watermark: { ...opts.watermark, position } })} options={POSITIONS} />
          </div>
          <Slider label="Size" value={opts.watermark.size} min={1} max={12} step={0.5} digits={1} signed={false} track="start" onChange={(size) => up({ watermark: { ...opts.watermark, size } })} />
          <Slider label="Opacity" value={opts.watermark.opacity} min={10} max={100} signed={false} track="start" onChange={(opacity) => up({ watermark: { ...opts.watermark, opacity } })} />
        </>}
      </div>
      <div className="field">
        <span className="field-label">Metadata</span>
        <Segmented label="Metadata" value={opts.metadata} onChange={(metadata) => up({ metadata })} className="seg-xs"
          options={[{ value: 'recipe', label: 'Recipe and copyright' }, { value: 'copyright', label: 'Copyright only' }, { value: 'none', label: 'None' }]} />
        {opts.metadata !== 'none' && <input className="input" aria-label="Copyright" placeholder="Copyright, e.g. © 2026 Your Name" value={opts.copyright} onChange={(e) => up({ copyright: e.target.value })} />}
        <span className="field-hint">Embedded in JPEG files as XMP. Camera EXIF from the original is not copied.</span>
      </div>
      {dims && <p className="dialog-note mono">{dims[0]} × {dims[1]} px · sRGB · 8-bit · .{EXT[opts.format]}</p>}
    </>
  );
}

const DELIVERY_RECIPES_KEY = 'chromalab.delivery-recipes';
const MAX_DELIVERY_RECIPES = 20;

type DeliveryRecipe = { name: string; options: ExportOptions };

function readDeliveryRecipes(): DeliveryRecipe[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(DELIVERY_RECIPES_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((entry) => typeof entry?.name === 'string' && entry.options && typeof entry.options === 'object') : [];
  } catch { return []; }
}

function ExportProfiles({ current, apply }: { current: ExportOptions; apply: (options: Partial<ExportOptions>) => void }) {
  const [profiles, setProfiles] = useState<ExportProfile[]>([]);
  const [saved, setSaved] = useState<DeliveryRecipe[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'locked' | 'error' | 'ready'>('idle');
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
  const load = async () => {
    setStatus('loading');
    try {
      const response = await fetch('/api/billing/export-profiles', { cache: 'no-store' });
      if (response.status === 403) { setStatus('locked'); return; }
      if (!response.ok) throw new Error('Unavailable');
      const list = await response.json() as ExportProfile[];
      const recipes = readDeliveryRecipes();
      setProfiles(list);
      setSaved(recipes);
      setSelected(recipes.length ? `saved:${recipes[0].name}` : `profile:${list[0]?.name ?? ''}`);
      setStatus('ready');
    } catch { setStatus('error'); }
  };

  const options = [
    ...saved.map((recipe) => ({ ...recipe, value: `saved:${recipe.name}`, label: recipe.name })),
    ...profiles.map((profile) => ({ ...profile, value: `profile:${profile.name}`, label: profile.name })),
  ];
  const persist = (recipes: DeliveryRecipe[]) => {
    try {
      localStorage.setItem(DELIVERY_RECIPES_KEY, JSON.stringify(recipes));
      setSaved(recipes);
      return true;
    } catch {
      toast('Could not save export recipes on this browser');
      return false;
    }
  };

  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const recipes = readDeliveryRecipes();
    if (recipes.some((recipe) => recipe.name.toLowerCase() === trimmed.toLowerCase())) {
      toast('Choose a different recipe name');
      return;
    }
    if (recipes.length >= MAX_DELIVERY_RECIPES) {
      toast('Remove a saved recipe before adding another');
      return;
    }
    if (!persist([...recipes, { name: trimmed, options: current }])) return;
    setSelected(`saved:${trimmed}`);
    setName('');
    toast('Delivery recipe saved');
  };

  const remove = () => {
    if (!persist(readDeliveryRecipes().filter((recipe) => `saved:${recipe.name}` !== selected))) return;
    setSelected(`profile:${profiles[0]?.name ?? ''}`);
    toast('Delivery recipe removed');
  };

  return (
    <div className="field export-profiles">
      {status === 'ready' ? (
        <>
          <span className="field-label">Delivery profiles and recipes</span>
          <div className="row-2 flex-wrap">
            <FieldSelect label="Delivery profile or recipe" value={selected} onChange={setSelected} options={options} />
            <button type="button" className="btn btn-secondary" onClick={() => { const profile = options.find(({ value }) => value === selected); if (profile) apply(profile.options); }}>Apply</button>
            {selected.startsWith('saved:') && <button type="button" className="btn btn-quiet" onClick={remove}>Remove recipe</button>}
          </div>
          <div className="row-2 flex-wrap">
            <input className="input" aria-label="New delivery recipe name" placeholder="Recipe name" value={name} maxLength={50} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => {
              if (event.key === 'Enter') { event.preventDefault(); save(); }
            }} />
            <button type="button" className="btn btn-secondary" disabled={!name.trim()} onClick={save}>Save current settings</button>
          </div>
          <span className="field-hint">Saved recipes are available for single and batch exports on this browser.</span>
        </>
      ) : status === 'locked' ? (
        <p className="field-hint" role="status">Delivery profiles and saved recipes are included in Pro. <Link href="/pricing" className="underline">Compare plans</Link></p>
      ) : (
        <button type="button" className="btn btn-secondary btn-sm self-start" onClick={load} disabled={status === 'loading'}>{status === 'loading' ? 'Loading profiles…' : status === 'error' ? 'Retry loading profiles' : 'Load Pro delivery recipes'}</button>
      )}
    </div>
  );
}

export function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const engine = useEditor((s) => s.engine);
  const name = useEditor((s) => s.name);
  const recipe = useEditor((s) => s.recipe);
  const [opts, setOpts] = useState<ExportOptions>(defaultExportOptions);
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { setOpts(loadExportPrefs()); d.showModal(); }
    if (!open && d.open) d.close();
  }, [open]);

  const outW = engine?.outWidth ?? 0, outH = engine?.outHeight ?? 0;
  const dims = exportDims(outW || 1, outH || 1, opts.size, opts.sizeValue);

  const run = async () => {
    if (!engine) return;
    saveExportPrefs(opts);
    setProgress(0);
    try {
      const blob = await exportWithEngine(engine, recipe, opts, setProgress);
      const ext = blob.type === 'image/tiff' ? 'tif' : EXT[opts.format];
      download(blob, `${fileNameFrom(opts.fileName, slug(name), 0)}.${ext}`);
      toast(blob.type.includes(opts.format === 'jpeg' ? 'jpeg' : opts.format) ? `Saved ${dims[0]} × ${dims[1]} ${ext.toUpperCase()}, ${(blob.size / 1048576).toFixed(1)} MB` : `This browser cannot encode ${opts.format.toUpperCase()}, saved as ${blob.type.split('/')[1].toUpperCase()}`);
      ref.current?.close();
    } catch (err) {
      console.error(err);
      toast('Export failed. Try a smaller size');
    } finally {
      setProgress(null);
      useEditor.getState().redraw();
    }
  };

  return (
    <dialog ref={ref} className="dialog dialog-wide" onClose={onClose} aria-labelledby="export-title">
      <form className="dialog-body" onSubmit={(ev) => { ev.preventDefault(); if (progress === null) run(); }}>
        <header className="dialog-head">
          <h2 id="export-title">Export</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={() => ref.current?.close()}><Icon name="x" /></button>
        </header>
        {open && <ExportOptionsForm opts={opts} set={setOpts} dims={dims} />}
        {progress !== null && <div className="busy-bar is-inline" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ transform: `scaleX(${progress})` }} /></div>}
        <footer className="dialog-foot">
          <button type="button" className="btn btn-secondary" onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={progress !== null}>{progress !== null ? 'Exporting' : 'Export'}</button>
        </footer>
      </form>
    </dialog>
  );
}

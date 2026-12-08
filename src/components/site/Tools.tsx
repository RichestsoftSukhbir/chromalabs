'use client';

import { useRef, useState } from 'react';
import { parseXmp, readXmpValues, MAX_PRESET_BYTES, type XmpResult } from '@/lib/recipe/files';
import { RecipeList } from '@/components/editor/LibraryPanel';
import { ACCEPT_ATTR, decodeFile, validateFile } from '@/lib/editor-actions';
import { srgbToLab } from '@/lib/color/metrics';
import { useLibrary } from '@/store/library';
import { summarize } from '@/lib/recipe/explain';
import { newId } from '@/lib/storage';

export function DropZone({ accept, label, onFile, disabled = false }: { accept: string; label: string; onFile: (f: File) => void; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 border border-dashed bg-canvas px-4 py-4 transition-colors ${over ? 'border-accent bg-raised' : 'border-line-strong'}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f && !disabled) onFile(f); }}
    >
      <p className="text-[14px] text-fg-2">{label}</p>
      <button type="button" className="btn btn-secondary" disabled={disabled} onClick={() => ref.current?.click()}>Choose a file</button>
      <input ref={ref} type="file" accept={accept} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f && !disabled) onFile(f); e.target.value = ''; }} />
    </div>
  );
}

export function XmpInspector() {
  const [res, setRes] = useState<{ name: string; result: XmpResult; raw: Record<string, string | string[]> } | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <DropZone accept=".xmp" label="Drop a Lightroom or Camera Raw .xmp preset" onFile={async (f) => {
        setError(''); setSaved(false); setRes(null);
        if (f.size > MAX_PRESET_BYTES) { setError('That file is over 1 MB'); return; }
        try { const text = await f.text(); setRes({ name: f.name, result: parseXmp(text), raw: readXmpValues(text) }); }
        catch (e) { setRes(null); setError(e instanceof Error ? e.message : 'Could not read that file'); }
      }} />
      {error && <p className="text-[13px] text-warn">{error}</p>}
      {res && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h3 className="text-[16px] font-medium">{res.result.name}</h3>
            <span className="mono text-[12px] text-fg-3">{res.result.mapped.length} mapped · {res.result.unsupported.length} not supported{res.result.processVersion ? ` · process ${res.result.processVersion}` : ''}</span>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="border border-line bg-canvas p-4">
              <div className="mb-2 text-[12px] text-fg-3">What it does</div>
              <RecipeList recipe={res.result.recipe} empty="No supported adjustments in this file" />
            </div>
            <div className="border border-line bg-canvas p-4">
              <div className="mb-2 text-[12px] text-fg-3">Every setting in the file</div>
              <table className="w-full text-[12px]">
                <tbody>
                  {Object.entries(res.raw).filter(([k]) => k !== 'Name').map(([k, v]) => {
                    const state = res.result.mapped.includes(k) ? 'mapped' : res.result.unsupported.some((u) => u.startsWith(k)) ? 'unsupported' : 'ignored';
                    return (
                      <tr key={k} className="border-t border-line first:border-0">
                        <td className="mono py-1 pr-3 text-fg-2">{k}</td>
                        <td className="mono max-w-[140px] truncate py-1 pr-3 text-fg">{Array.isArray(v) ? `${v.length} points` : v}</td>
                        <td className={`py-1 text-right ${state === 'mapped' ? 'text-accent' : state === 'unsupported' ? 'text-warn' : 'text-fg-3'}`}>{state}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <div>
            <button type="button" className="btn btn-secondary btn-sm" disabled={saved} onClick={() => {
              useLibrary.getState().addPreset({ id: newId(), name: res.result.name, note: summarize(res.result.recipe), collection: 'imported', recipe: res.result.recipe });
              setSaved(true);
            }}>{saved ? 'Added to your presets' : 'Add to your presets'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

type Swatch = { r: number; g: number; b: number; share: number };

/** k-means in Lab on a downsampled copy; deterministic seeding by luminance spread. */
function extractPalette(data: Uint8ClampedArray, k = 6): Swatch[] {
  const px: [number, number, number, number, number, number][] = [];
  for (let i = 0; i < data.length; i += 4 * 3) {
    if (data[i + 3] < 128) continue;
    const [L, a, b] = srgbToLab(data[i], data[i + 1], data[i + 2]);
    px.push([L, a, b, data[i], data[i + 1], data[i + 2]]);
  }
  if (!px.length) return [];
  k = Math.min(k, px.length);
  const sorted = [...px].sort((p, q) => p[0] - q[0]);
  let centers = Array.from({ length: k }, (_, i) => sorted[Math.floor(((i + 0.5) / k) * sorted.length)].slice(0, 3));
  const assign = new Array(px.length).fill(0);
  for (let iter = 0; iter < 12; iter++) {
    px.forEach((p, i) => {
      let best = 0, bd = Infinity;
      centers.forEach((c, j) => { const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (d < bd) { bd = d; best = j; } });
      assign[i] = best;
    });
    centers = centers.map((c, j) => {
      const m = px.filter((_, i) => assign[i] === j);
      return m.length ? [0, 1, 2].map((d) => m.reduce((s, p) => s + p[d], 0) / m.length) : c;
    });
  }
  return centers.map((_, j) => {
    const m = px.filter((__, i) => assign[i] === j);
    const avg = (d: number) => Math.round(m.reduce((s, p) => s + p[d], 0) / Math.max(1, m.length));
    return { r: avg(3), g: avg(4), b: avg(5), share: m.length / px.length };
  }).filter((s) => s.share > 0.01).sort((a, b) => b.share - a.share);
}

const hex = ({ r, g, b }: Swatch) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

export function PaletteExtractor() {
  const [palette, setPalette] = useState<Swatch[] | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);

  async function analyze(input: File | 'sample') {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(''); setPalette(null); setPreview(null); setCopied('');
    let bmp: ImageBitmap | undefined;
    try {
      let file: File;
      if (input === 'sample') {
        const response = await fetch('/samples/red-rocks.jpg');
        if (!response.ok) throw new Error('The sample image is unavailable.');
        file = new File([await response.blob()], 'red-rocks.jpg', { type: 'image/jpeg' });
      } else { file = input; }
      const error = validateFile(file);
      if (error) throw new Error(error);
      bmp = await decodeFile(file);
      const k = Math.min(1, 360 / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bmp.width * k));
      canvas.height = Math.max(1, Math.round(bmp.height * k));
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('This browser could not prepare the image.');
      context.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const result = extractPalette(context.getImageData(0, 0, canvas.width, canvas.height).data);
      if (!result.length) throw new Error('This photo has no visible pixels to sample.');
      setPalette(result);
      setPreview(canvas.toDataURL('image/png'));
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'That image could not be decoded.'); }
    finally { bmp?.close(); locked.current = false; setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-4">
      <DropZone accept={ACCEPT_ATTR} label="Drop a photo to pull out its dominant colors" disabled={busy} onFile={(file) => void analyze(file)} />
      <button type="button" className="btn btn-quiet self-start" disabled={busy} onClick={() => void analyze('sample')}>Try a sample image</button>
      {error && <p className="text-[13px] text-warn">{error}</p>}
      {palette && (
        <div className="flex flex-col gap-3 sm:flex-row">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview && <img src={preview} alt="Image used to extract the palette" className="w-full rounded-sm object-contain sm:w-48" />}
          <ul className="flex flex-1 flex-col gap-1">
            {palette.map((s, index) => (
              <li key={`${hex(s)}-${index}`}>
                <button type="button" className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-raised"
                  onClick={async () => { try { await navigator.clipboard.writeText(hex(s)); setCopied(hex(s)); } catch {} }}>
                  <span className="h-6 w-10 rounded-md shadow-[inset_0_0_0_1px_var(--color-line)]" style={{ background: hex(s) }} />
                  <span className="mono text-[13px] text-fg">{hex(s)}</span>
                  <span className="mono ml-auto text-[12px] text-fg-3">{copied === hex(s) ? 'copied' : `${Math.round(s.share * 100)}%`}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

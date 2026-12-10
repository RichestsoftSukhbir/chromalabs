'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Download, ImagePlus } from 'lucide-react';
import { getEditSuggestions, type EditSuggestion } from '@/lib/edit-suggestions';
import { defaultRecipe } from '@/lib/recipe/recipe';
import { ACCEPT_ATTR, decodeFile, download, samplePixels, validateFile } from '@/lib/editor-actions';
import { defaultExportOptions, encode, exportDims, EXT, MIME, type ExportFormat } from '@/lib/export';
import { loadScene } from '@/lib/scenes';
import { photoHistogram, type Channel } from '@/lib/color/histogram';
import { RangeField } from '@/components/ui/RangeField';
import { FieldSelect } from '@/components/ui/FieldSelect';
import { imagePreview } from '@/lib/image-converter';
import { LocalImagePreview } from './LocalImagePreview';
import { DropZone } from './Tools';

type ImageInput = File | 'sample';
type Format = ExportFormat;

const FORMATS = [
  { value: 'jpeg', label: 'JPEG' }, { value: 'png', label: 'PNG' }, { value: 'webp', label: 'WebP' }, { value: 'tiff', label: 'TIFF' },
] as const;
const SIZES = [
  { value: '1280', label: '1,280 px' }, { value: '2048', label: '2,048 px' },
  { value: '3200', label: '3,200 px' }, { value: 'custom', label: 'Custom' },
] as const;
type EdgeSize = (typeof SIZES)[number]['value'];
const CHANNELS = [
  { value: 'luma', label: 'Brightness' }, { value: 'red', label: 'Red' },
  { value: 'green', label: 'Green' }, { value: 'blue', label: 'Blue' },
] as const;

async function readPhoto(input: ImageInput) {
  if (input === 'sample') return { bitmap: await loadScene('red-rocks'), name: 'Red rocks at sunrise' };
  const error = validateFile(input);
  if (error) throw new Error(error);
  return { bitmap: await decodeFile(input), name: input.name.replace(/\.[^.]+$/, '') };
}

function PhotoInput({ onPick, busy }: { onPick: (input: ImageInput) => void; busy: boolean }) {
  return (
    <>
      <DropZone accept={ACCEPT_ATTR} label="Drop a photo or compatible RAW file" disabled={busy} onFile={onPick} />
      <button type="button" className="btn btn-quiet mt-1 self-start" disabled={busy} onClick={() => onPick('sample')}><ImagePlus size={15} /> Try a sample photo</button>
    </>
  );
}

export function PhotoResizer() {
  const [photo, setPhoto] = useState<{ input: ImageInput; width: number; height: number; name: string } | null>(null);
  const [format, setFormat] = useState<Format>('jpeg');
  const [size, setSize] = useState<EdgeSize>('2048');
  const [custom, setCustom] = useState('1600');
  const [quality, setQuality] = useState(90);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [avifSupported] = useState(() => {
    if (typeof document === 'undefined') return false;
    try { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1; return canvas.toDataURL('image/avif').startsWith('data:image/avif'); } catch { return false; }
  });
  const lock = useRef(false);
  const edge = Number(size === 'custom' ? custom : size);
  const validEdge = Number.isInteger(edge) && edge >= 32 && edge <= 8192;
  const dims = photo && validEdge ? exportDims(photo.width, photo.height, 'long', edge) : null;

  const pick = async (input: ImageInput) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setStatus(''); setPhoto(null);
    try {
      const { bitmap, name } = await readPhoto(input);
      setPhoto({ input, name, width: bitmap.width, height: bitmap.height });
      if (input !== 'sample') bitmap.close();
    } catch (error) { setError(error instanceof Error ? error.message : 'This photo could not be opened.'); }
    finally { lock.current = false; setBusy(false); }
  };

  const save = async () => {
    if (!photo || !dims || lock.current) return;
    lock.current = true; setBusy(true); setStatus(''); setError('');
    let bitmap: ImageBitmap | undefined;
    try {
      ({ bitmap } = await readPhoto(photo.input));
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = dims;
      const ctx = canvas.getContext('2d', { alpha: format !== 'jpeg' });
      if (!ctx) throw new Error('Image resizing is unavailable in this browser.');
      if (format === 'jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, ...dims); }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, ...dims);
      const blob = await encode(canvas, { ...defaultExportOptions(), format, quality, metadata: 'none' }, null);
      if (blob.type !== MIME[format]) throw new Error(`This browser could not encode ${format.toUpperCase()}. Choose another format.`);
      download(blob, `${photo.name}-${Math.max(...dims)}.${EXT[format]}`);
      setStatus(`Downloaded ${dims[0]} × ${dims[1]} · ${Math.max(1, Math.round(blob.size / 1024))} KB`);
    } catch (error) { setError(error instanceof Error ? error.message : 'The image could not be exported.'); }
    finally { if (photo.input !== 'sample') bitmap?.close(); lock.current = false; setBusy(false); }
  };

  return (
    <div className="photo-tool">
      <PhotoInput busy={busy} onPick={pick} />
      <div className="tool-controls">
        <div><label htmlFor="resize-format">Format</label><FieldSelect id="resize-format" label="Output format" value={format} options={[...FORMATS, ...(avifSupported ? [{ value: 'avif' as const, label: 'AVIF' }] : [])]} onChange={setFormat} disabled={busy} /></div>
        <div><label htmlFor="resize-long">Longest edge</label><FieldSelect id="resize-long" label="Longest edge" value={size} options={SIZES} onChange={setSize} disabled={busy} /></div>
        {size === 'custom' && <label>Pixels<input className="app-text-input" type="text" inputMode="numeric" value={custom} disabled={busy} onChange={(event) => setCustom(event.target.value)} /></label>}
        {(format === 'jpeg' || format === 'webp' || format === 'avif') && <RangeField label="Quality" min={35} max={100} value={quality} disabled={busy} onChange={setQuality} suffix="%" />}
      </div>
      {photo && <p className="tool-readout">{photo.name} · {photo.width} × {photo.height}{dims && ` → ${dims[0]} × ${dims[1]} px`}</p>}
      {!validEdge && <p className="text-warn text-sm">Enter a whole number from 32 to 8,192.</p>}
      <button type="button" className="btn btn-primary self-start" disabled={!photo || !dims || busy} onClick={save}><Download size={15} /> Download image</button>
      <div role="status" className="text-sm text-fg-2">{busy ? 'Processing photo…' : status}</div>
      {error && <p role="alert" className="text-sm text-warn">{error}</p>}
    </div>
  );
}

const SUGGESTION_LESSONS: Partial<Record<EditSuggestion['key'], string>> = {
  exposure: 'exposure',
  highlights: 'highlights-shadows',
  shadows: 'highlights-shadows',
  contrast: 'tone-curve',
  saturation: 'neutral-colour',
};

export function ExposureInspector() {
  const [result, setResult] = useState<{ name: string; preview: Blob; chart: ReturnType<typeof photoHistogram>; suggestions: EditSuggestion[] } | null>(null);
  const [channel, setChannel] = useState<Channel>('luma');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const pick = async (input: ImageInput) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setResult(null);
    let bitmap: ImageBitmap | undefined;
    try {
      const photo = await readPhoto(input);
      bitmap = photo.bitmap;
      const sample = samplePixels(bitmap, 640);
      const chart = photoHistogram(sample.data);
      if (!chart.pixels) throw new Error('The photo has no visible pixels to measure.');
      setResult({ name: photo.name, preview: await imagePreview(bitmap), chart, suggestions: getEditSuggestions(sample, defaultRecipe()) });
    } catch (error) { setError(error instanceof Error ? error.message : 'The photo could not be measured.'); }
    finally { if (input !== 'sample') bitmap?.close(); lock.current = false; setBusy(false); }
  };
  const bins = result?.chart.channels[channel] ?? [];
  const max = Math.max(1, ...bins);

  return (
    <div className="photo-tool">
      <PhotoInput busy={busy} onPick={pick} />
      {busy && <p role="status" className="text-sm text-fg-2">Reviewing photo…</p>}
      {error && <p role="alert" className="text-sm text-warn">{error}</p>}
      {result && (
        <div className="exposure-result">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <strong className="font-medium">{result.name}</strong>
            <div><FieldSelect label="Histogram channel" value={channel} options={CHANNELS} onChange={setChannel} /></div>
          </div>
          <div className="exposure-preview"><LocalImagePreview file={result.preview} alt="Photo used for the histogram" /></div>
          <div className="exposure-graph" role="img" aria-label={`${CHANNELS.find((item) => item.value === channel)?.label} histogram, dark to bright`}>
            {bins.map((bin, index) => <i key={index} data-channel={channel} style={{ height: `${(bin / max) * 100}%` }} />)}
          </div>
          <div className="exposure-axis"><span>0 · Black</span><span>128</span><span>255 · White</span></div>
          <dl className="exposure-stats">
            <div><dt>Near black</dt><dd>{(result.chart.shadows * 100).toFixed(2)}%</dd></div>
            <div><dt>Near white</dt><dd>{(result.chart.highlights * 100).toFixed(2)}%</dd></div>
          </dl>
          <section className="photo-review" aria-label="Editing suggestions">
            <h3>Editing suggestions</h3>
            {result.suggestions.length ? (
              <ul>
                {result.suggestions.map(({ key, title, reason }) => (
                  <li key={key}>
                    <strong>{title}</strong>
                    <p>{reason}</p>
                    {SUGGESTION_LESSONS[key] && <Link href={`/learn/${SUGGESTION_LESSONS[key]}`}>See how in Academy</Link>}
                  </li>
                ))}
              </ul>
            ) : <p>No strong light, contrast, or color issues stood out.</p>}
          </section>
        </div>
      )}
    </div>
  );
}

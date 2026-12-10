'use client';

// Standalone AI tools for the site: background remover and image enhancer.
// Both run on the device with the same models as Compose; photos are never uploaded.

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import { Download, Layers, RotateCcw, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CheckField } from '@/components/ui/CheckField';
import { RangeField } from '@/components/ui/RangeField';
import { FieldSelect } from '@/components/ui/FieldSelect';
import { ColorSwatch } from '@/components/compose/Controls';
import { decodeFile, download, slug, validateFile } from '@/lib/editor-actions';
import { segmentForeground } from '@/lib/segment';
import { decontaminate } from '@/lib/compose/edges';
import { defaultEnhance, enhanceImage, type EnhanceOptions } from '@/lib/enhance';
import type { Img } from '@/lib/vision';
import { ToolFilePicker } from './ToolFilePicker';

const MAX_EDGE = 6000;

async function loadPhoto(file: File): Promise<HTMLCanvasElement> {
  const problem = validateFile(file);
  if (problem) throw new Error(problem);
  const bmp = await decodeFile(file);
  try {
    const k = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  } finally { bmp.close(); }
}
const pixels = (c: HTMLCanvasElement): Img => ({ data: c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data, width: c.width, height: c.height });
const toCanvas = (img: Img) => {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return c;
};
const blobOf = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode the image.'))), type, q));
async function sample(name: string) {
  const r = await fetch(`/samples/${name}.jpg`);
  if (!r.ok) throw new Error('The sample image is unavailable.');
  return new File([await r.blob()], `${name}.jpg`, { type: 'image/jpeg' });
}

/** Before and after, split by a draggable divider (also works with the arrow keys). */
function Compare({ before, after, checker }: { before: HTMLCanvasElement; after: HTMLCanvasElement; checker?: boolean }) {
  const [at, setAt] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const a = useRef<HTMLDivElement>(null), b = useRef<HTMLDivElement>(null);
  useEffect(() => {
    for (const [host, c] of [[a.current, before], [b.current, after]] as const) {
      if (!host) continue;
      host.replaceChildren(c);
      c.className = 'ai-compare-img';
    }
  }, [before, after]);
  const move = (clientX: number) => { const r = box.current!.getBoundingClientRect(); setAt(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100))); };
  return (
    <div ref={box} className={`ai-compare ${checker ? 'is-checker' : ''}`} style={{ aspectRatio: `${after.width} / ${after.height}`, '--at': `${at}%` } as CSSProperties}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e.clientX); }}
      onPointerMove={(e) => { if (e.buttons) move(e.clientX); }}>
      <div ref={b} className="ai-compare-layer" />
      <div ref={a} className="ai-compare-layer ai-compare-before" />
      <span className="ai-compare-tag is-before">Original</span><span className="ai-compare-tag is-after">Result</span>
      <span className="ai-compare-handle" role="slider" tabIndex={0} aria-label="Compare original and result" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at)}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setAt((v) => Math.max(0, Math.min(100, v + (e.key === 'ArrowLeft' ? -5 : 5)))); } }} />
    </div>
  );
}

// ---------------------------------------------------------------------------

type Backdrop = 'transparent' | 'white' | 'color' | 'blur';
const BACKDROPS: { value: Backdrop; label: string }[] = [
  { value: 'transparent', label: 'Transparent' }, { value: 'white', label: 'White' }, { value: 'color', label: 'Color' }, { value: 'blur', label: 'Blurred original' },
];

export function BackgroundRemoverTool() {
  const router = useRouter();
  const [name, setName] = useState('photo');
  const [src, setSrc] = useState<HTMLCanvasElement | null>(null);
  const [cut, setCut] = useState<{ canvas: HTMLCanvasElement; mask: Float32Array } | null>(null);
  const [backdrop, setBackdrop] = useState<Backdrop>('transparent');
  const [color, setColor] = useState('#f2efe9');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  async function run(file: File) {
    setError(''); setCut(null); setSrc(null); setName(file.name.replace(/\.[^.]+$/, '') || 'photo');
    try {
      setStatus('Opening…');
      const c = await loadPhoto(file);
      setSrc(c);
      setStatus('AI is finding the subject…');
      const m = await segmentForeground(pixels(c), (stage, p) => setStatus(stage === 'download' ? `Downloading the AI model, ${Math.round(p)}% (once only)` : 'AI is finding the subject…'));
      const { maskCanvas } = await import('@/lib/compose/doc');
      const mc = maskCanvas(m.data, c.width, c.height, true);
      // remove old-background color from the soft edges, then apply the mask
      const clean = decontaminate(c, 0, 0, { canvas: mc, x: 0, y: 0 });
      const g = clean.getContext('2d')!;
      g.globalCompositeOperation = 'destination-in'; g.drawImage(mc, 0, 0);
      setCut({ canvas: clean, mask: m.data });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The photo could not be processed.');
    } finally { setStatus(''); }
  }

  const result = useMemo(() => {
    if (!src || !cut) return null;
    const c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    const g = c.getContext('2d')!;
    if (backdrop === 'white' || backdrop === 'color') { g.fillStyle = backdrop === 'white' ? '#ffffff' : color; g.fillRect(0, 0, c.width, c.height); }
    if (backdrop === 'blur') { g.filter = `blur(${Math.max(4, Math.round(Math.max(c.width, c.height) / 80))}px)`; g.drawImage(src, 0, 0); g.filter = 'none'; }
    g.drawImage(cut.canvas, 0, 0);
    return c;
  }, [src, cut, backdrop, color]);

  async function save(type: 'png' | 'jpeg') {
    if (!result) return;
    let out = result;
    if (type === 'jpeg' && backdrop === 'transparent') {
      out = document.createElement('canvas'); out.width = result.width; out.height = result.height;
      const g = out.getContext('2d')!; g.fillStyle = '#ffffff'; g.fillRect(0, 0, out.width, out.height); g.drawImage(result, 0, 0);
    }
    download(await blobOf(out, `image/${type}`, 0.92), `${slug(name)}-cutout.${type === 'png' ? 'png' : 'jpg'}`);
  }

  async function openInCompose() {
    if (!src || !cut) return;
    const [{ docFromImage, maskCanvas }, { setPending }] = await Promise.all([import('@/lib/compose/doc'), import('@/lib/compose/files')]);
    const doc = docFromImage(name, src);
    doc.layers = [{ ...doc.layers[0], mask: { canvas: maskCanvas(cut.mask, src.width, src.height, true), x: 0, y: 0, enabled: true } }];
    setPending(doc);
    router.push('/compose');
  }

  return (
    <div className="utility-workspace ai-tool" aria-busy={!!status}>
      {!src && <>
        <ToolFilePicker accept="image/*,.heic,.heif" label="Drop a photo to remove its background" hint="People, pets and products. Your photo stays on this device." disabled={!!status} onPick={(f) => void run(f[0])} />
        <button type="button" className="home-text-link ai-sample" disabled={!!status} onClick={async () => run(await sample('street-cyclist'))}>Try a sample photo</button>
      </>}
      {status && <p className="ai-status" role="status"><Sparkles size={15} aria-hidden="true" />{status}</p>}
      {error && <p role="alert" className="app-field-error">{error}</p>}
      {src && result && <>
        <Compare before={src} after={result} checker={backdrop === 'transparent'} />
        <div className="utility-controls">
          <div className="utility-field"><span>Background</span><FieldSelect label="Background" value={backdrop} options={BACKDROPS} onChange={setBackdrop} /></div>
          {backdrop === 'color' && <div className="utility-field"><span>Color</span><ColorSwatch label="Background color" value={color} onChange={setColor} /></div>}
        </div>
        <div className="utility-actions">
          <Button type="button" onClick={() => void save('png')}><Download size={15} />Download PNG</Button>
          <Button type="button" variant="outline" onClick={() => void save('jpeg')}><Download size={15} />Download JPG</Button>
          <Button type="button" variant="outline" onClick={() => void openInCompose()}><Layers size={15} />Refine in Compose</Button>
          <Button type="button" variant="ghost" onClick={() => { setSrc(null); setCut(null); }}><RotateCcw size={15} />New photo</Button>
        </div>
      </>}
    </div>
  );
}

// ---------------------------------------------------------------------------

export function ImageEnhancerTool() {
  const [name, setName] = useState('photo');
  const [src, setSrc] = useState<HTMLCanvasElement | null>(null);
  const [out, setOut] = useState<HTMLCanvasElement | null>(null);
  const [opts, setOpts] = useState<EnhanceOptions>(defaultEnhance);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const canUpscale = !!src && Math.max(src.width, src.height) <= 1600;

  async function enhance(c: HTMLCanvasElement, o: EnhanceOptions) {
    setError('');
    try {
      setStatus('Enhancing…');
      await new Promise((r) => setTimeout(r, 30));
      const img = await enhanceImage(pixels(c), { ...o, upscale: o.upscale && Math.max(c.width, c.height) <= 1600 },
        (stage, p) => setStatus(p !== undefined && p < 100 ? `${stage}, ${Math.round(p)}%` : `${stage}…`));
      setOut(toCanvas(img));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The photo could not be enhanced.');
    } finally { setStatus(''); }
  }

  async function open(file: File) {
    setError(''); setOut(null); setName(file.name.replace(/\.[^.]+$/, '') || 'photo');
    try { const c = await loadPhoto(file); setSrc(c); await enhance(c, opts); }
    catch (e) { setError(e instanceof Error ? e.message : 'The photo could not be opened.'); }
  }

  // the comparison needs both images at the same size
  const before = useMemo(() => {
    if (!src || !out || (src.width === out.width && src.height === out.height)) return src;
    const c = document.createElement('canvas'); c.width = out.width; c.height = out.height;
    const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }, [src, out]);
  const set = (p: Partial<EnhanceOptions>) => setOpts((o) => ({ ...o, ...p }));

  return (
    <div className="utility-workspace ai-tool" aria-busy={!!status}>
      {!src && <>
        <ToolFilePicker accept="image/*,.heic,.heif" label="Drop a photo to enhance it" hint="Fixes light and color, cleans noise and sharpens. Your photo stays on this device." disabled={!!status} onPick={(f) => void open(f[0])} />
        <button type="button" className="home-text-link ai-sample" disabled={!!status} onClick={async () => open(await sample('city-rooftops'))}>Try a sample photo</button>
      </>}
      {status && <p className="ai-status" role="status"><Sparkles size={15} aria-hidden="true" />{status}</p>}
      {error && <p role="alert" className="app-field-error">{error}</p>}
      {src && before && out && <>
        <Compare before={before} after={out} />
        <div className="utility-controls ai-enhance-controls">
          <CheckField label="Fix light and color" checked={opts.light} onChange={(v) => set({ light: v })} />
          <CheckField label="Reduce noise" checked={opts.denoise} onChange={(v) => set({ denoise: v })} />
          <CheckField label="Sharpen details" checked={opts.sharpen} onChange={(v) => set({ sharpen: v })} />
          <CheckField label={canUpscale ? 'AI upscale 2×' : 'AI upscale 2× (for photos up to 1600 px)'} checked={opts.upscale && canUpscale} disabled={!canUpscale} onChange={(v) => set({ upscale: v })} />
          <RangeField label="Strength" min={0} max={100} value={opts.strength} suffix="%" onChange={(v) => set({ strength: v })} />
        </div>
        <div className="utility-actions">
          <Button type="button" disabled={!!status} onClick={() => void enhance(src, opts)}><Sparkles size={15} />Apply settings</Button>
          <Button type="button" variant="outline" disabled={!!status} onClick={async () => download(await blobOf(out, 'image/jpeg', 0.93), `${slug(name)}-enhanced.jpg`)}><Download size={15} />Download JPG</Button>
          <Button type="button" variant="outline" disabled={!!status} onClick={async () => download(await blobOf(out, 'image/png'), `${slug(name)}-enhanced.png`)}><Download size={15} />Download PNG</Button>
          <Button type="button" variant="ghost" onClick={() => { setSrc(null); setOut(null); }}><RotateCcw size={15} />New photo</Button>
        </div>
        <p className="muted ai-size-note">{out.width} × {out.height} px{out.width !== src.width ? ` (from ${src.width} × ${src.height})` : ''}</p>
      </>}
    </div>
  );
}

'use client';

// Rendering, encoding and packaging for export. Encoders: the browser for JPEG/PNG/WebP/AVIF,
// UTIF for TIFF, fflate for ZIP. JPEG exports can carry the edit recipe as XMP.

import { createEngine } from '@/lib/engine/create';
import { Engine, type ImageSource } from '@/lib/engine/engine';
import { ENGINE_VERSION, outputSize, type Recipe } from '@/lib/recipe/recipe';
import { explain } from '@/lib/recipe/explain';

export type ExportFormat = 'jpeg' | 'png' | 'webp' | 'avif' | 'tiff';
export type SizeMode = 'original' | 'long' | 'short' | 'width' | 'height' | 'percent';
export type Position = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br';

export type ExportOptions = {
  format: ExportFormat;
  quality: number;
  size: SizeMode;
  sizeValue: number;
  sharpen: 'none' | 'screen' | 'print';
  sharpenAmount: 'low' | 'standard' | 'high';
  watermark: { enabled: boolean; text: string; size: number; position: Position; opacity: number };
  metadata: 'recipe' | 'copyright' | 'none';
  copyright: string;
  fileName: string;
};

export const defaultExportOptions = (): ExportOptions => ({
  format: 'jpeg', quality: 92, size: 'original', sizeValue: 2048,
  sharpen: 'none', sharpenAmount: 'standard',
  watermark: { enabled: false, text: '© ', size: 3, position: 'br', opacity: 70 },
  metadata: 'recipe', copyright: '', fileName: '{name}',
});

export const MIME: Record<ExportFormat, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', tiff: 'image/tiff' };
export const EXT: Record<ExportFormat, string> = { jpeg: 'jpg', png: 'png', webp: 'webp', avif: 'avif', tiff: 'tif' };

export function exportDims(w: number, h: number, mode: SizeMode, value: number): [number, number] {
  const v = Math.max(1, value || 1);
  let k = 1;
  if (mode === 'long') k = v / Math.max(w, h);
  else if (mode === 'short') k = v / Math.min(w, h);
  else if (mode === 'width') k = v / w;
  else if (mode === 'height') k = v / h;
  else if (mode === 'percent') k = v / 100;
  k = Math.min(k, 1); // never upscale on export
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

export function fileNameFrom(template: string, name: string, index: number) {
  const base = template.replace('{name}', name).replace('{n}', String(index + 1).padStart(3, '0')).replace('{date}', new Date().toISOString().slice(0, 10));
  return base.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'chromalab';
}

/** Unsharp mask on the final pixels, sized for screen or print viewing. */
export function outputSharpen(img: ImageData, kind: 'screen' | 'print', amount: 'low' | 'standard' | 'high') {
  const a = { low: 0.25, standard: 0.45, high: 0.7 }[amount] * (kind === 'print' ? 1.4 : 1);
  const { width: w, height: h, data } = img;
  const src = new Uint8ClampedArray(data);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) {
      const blur = (src[i + c - 4] + src[i + c + 4] + src[i + c - w * 4] + src[i + c + w * 4] + 4 * src[i + c]) / 8;
      data[i + c] = src[i + c] + (src[i + c] - blur) * a * 2;
    }
  }
}

export function drawWatermark(g: CanvasRenderingContext2D, w: number, h: number, wm: ExportOptions['watermark']) {
  if (!wm.enabled || !wm.text.trim()) return;
  const size = Math.max(10, Math.round((Math.min(w, h) * wm.size) / 100));
  const pad = size;
  g.save();
  g.font = `500 ${size}px "IBM Plex Sans", system-ui, sans-serif`;
  g.globalAlpha = wm.opacity / 100;
  g.fillStyle = '#ffffff';
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = size / 6;
  const [v, hz] = wm.position.split('') as [string, string];
  g.textAlign = hz === 'l' ? 'left' : hz === 'c' ? 'center' : 'right';
  g.textBaseline = v === 't' ? 'top' : v === 'm' ? 'middle' : 'bottom';
  const x = hz === 'l' ? pad : hz === 'c' ? w / 2 : w - pad;
  const y = v === 't' ? pad : v === 'm' ? h / 2 : h - pad;
  g.fillText(wm.text, x, y);
  g.restore();
}

const escapeXml = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

export function buildXmp(recipe: Recipe | null, copyright: string): string {
  const history = recipe ? explain(recipe).map((e) => `${e.name} ${e.value}`).join('; ') : '';
  return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:chromalab="https://chromalab.app/ns/1.0/"
 xmp:CreatorTool="ChromaLab ${ENGINE_VERSION}" xmp:ModifyDate="${new Date().toISOString()}"${recipe ? ` chromalab:EditSummary="${escapeXml(history)}"` : ''}>
${copyright ? `<dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(copyright)}</rdf:li></rdf:Alt></dc:rights>` : ''}
${recipe ? `<chromalab:Recipe>${escapeXml(JSON.stringify(recipe))}</chromalab:Recipe>` : ''}
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`;
}

/** Inserts an XMP APP1 segment right after the JPEG start-of-image marker. */
export async function embedXmpInJpeg(jpeg: Blob, xmp: string): Promise<Blob> {
  const bytes = new Uint8Array(await jpeg.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return jpeg;
  const header = new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0');
  const body = new TextEncoder().encode(xmp);
  const len = 2 + header.length + body.length;
  if (len > 0xffff) return jpeg; // too large for one segment; skip rather than corrupt the file
  const seg = new Uint8Array(4 + header.length + body.length);
  seg.set([0xff, 0xe1, len >> 8, len & 0xff]);
  seg.set(header, 4);
  seg.set(body, 4 + header.length);
  return new Blob([bytes.slice(0, 2), seg, bytes.slice(2)], { type: 'image/jpeg' });
}

export async function encode(canvas: HTMLCanvasElement, opts: ExportOptions, recipe: Recipe | null): Promise<Blob> {
  if (opts.format === 'tiff') {
    const UTIF = (await import('utif')).default;
    const g = canvas.getContext('2d')!;
    const rgba = g.getImageData(0, 0, canvas.width, canvas.height).data;
    const buf: ArrayBuffer = UTIF.encodeImage(rgba, canvas.width, canvas.height);
    return new Blob([buf], { type: 'image/tiff' });
  }
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, MIME[opts.format], opts.quality / 100));
  if (!blob) throw new Error('The browser could not encode this image');
  if (blob.type === 'image/jpeg' && opts.metadata !== 'none') {
    return embedXmpInJpeg(blob, buildXmp(opts.metadata === 'recipe' ? recipe : null, opts.copyright));
  }
  return blob;
}

/** Applies size, sharpening and watermark to a full-size render. */
export async function finish(engine: Engine, opts: ExportOptions, onProgress?: (p: number) => void): Promise<HTMLCanvasElement> {
  const [w, h] = exportDims(engine.outWidth, engine.outHeight, opts.size, opts.sizeValue);
  const canvas = await engine.renderToCanvas(w, h, onProgress);
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  if (opts.sharpen !== 'none') {
    const img = g.getImageData(0, 0, w, h);
    outputSharpen(img, opts.sharpen, opts.sharpenAmount);
    g.putImageData(img, 0, 0);
  }
  drawWatermark(g, w, h, opts.watermark);
  return canvas;
}

export async function exportWithEngine(engine: Engine, recipe: Recipe, opts: ExportOptions, onProgress?: (p: number) => void) {
  engine.setRecipe(recipe);
  const canvas = await finish(engine, opts, onProgress);
  return encode(canvas, opts, recipe);
}

/** Renders one source + recipe in a throwaway engine (batch export, library actions). */
export async function exportSource(source: ImageSource, recipe: Recipe, opts: ExportOptions): Promise<Blob> {
  const e = createEngine(document.createElement('canvas'));
  try {
    e.setImage(source);
    return await exportWithEngine(e, recipe, opts);
  } finally {
    e.dispose();
  }
}

export async function zip(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const { zipSync } = await import('fflate');
  const entries: Record<string, Uint8Array> = {};
  const used = new Set<string>();
  for (const f of files) {
    let name = f.name, i = 2;
    while (used.has(name)) name = f.name.replace(/(\.[^.]+)$/, ` (${i++})$1`);
    used.add(name);
    entries[name] = new Uint8Array(await f.blob.arrayBuffer());
  }
  // already-compressed images gain nothing from deflate
  const out = zipSync(entries, { level: 0 });
  return new Blob([out.buffer as ArrayBuffer], { type: 'application/zip' });
}

export const exportedSize = (srcW: number, srcH: number, recipe: Recipe, opts: ExportOptions) => {
  const [ow, oh] = outputSize(srcW, srcH, recipe.crop);
  return exportDims(ow, oh, opts.size, opts.sizeValue);
};

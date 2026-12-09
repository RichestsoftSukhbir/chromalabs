'use client';

// Encoders for every export format Compose offers. Browser codecs where they exist,
// small hand-written writers (BMP, ICO, SVG) and npm packages for the rest.

import type { Doc } from './doc';
import { ctx2d, makeCanvas } from './doc';
import { flatten } from './render';

export const FORMATS = [
  { id: 'png', label: 'PNG', ext: 'png', mime: 'image/png', alpha: true, quality: false, note: 'Lossless, keeps transparency' },
  { id: 'jpeg', label: 'JPEG', ext: 'jpg', mime: 'image/jpeg', alpha: false, quality: true, note: 'Small photos, no transparency' },
  { id: 'webp', label: 'WebP', ext: 'webp', mime: 'image/webp', alpha: true, quality: true, note: 'Small files for the web' },
  { id: 'avif', label: 'AVIF', ext: 'avif', mime: 'image/avif', alpha: true, quality: true, note: 'Smallest files, newer browsers' },
  { id: 'gif', label: 'GIF', ext: 'gif', mime: 'image/gif', alpha: true, quality: false, note: 'Up to 256 colors' },
  { id: 'tiff', label: 'TIFF', ext: 'tif', mime: 'image/tiff', alpha: true, quality: false, note: 'Uncompressed, for print and archives' },
  { id: 'bmp', label: 'BMP', ext: 'bmp', mime: 'image/bmp', alpha: false, quality: false, note: 'Uncompressed bitmap' },
  { id: 'ico', label: 'ICO', ext: 'ico', mime: 'image/x-icon', alpha: true, quality: false, note: 'Favicon with 16 to 256 px sizes' },
  { id: 'pdf', label: 'PDF', ext: 'pdf', mime: 'application/pdf', alpha: false, quality: true, note: 'One page at the image size' },
  { id: 'svg', label: 'SVG', ext: 'svg', mime: 'image/svg+xml', alpha: true, quality: false, note: 'Image embedded in an SVG wrapper' },
  { id: 'psd', label: 'PSD', ext: 'psd', mime: 'image/vnd.adobe.photoshop', alpha: true, quality: false, note: 'Layered, opens in Photoshop' },
] as const;
export type FormatId = typeof FORMATS[number]['id'];

export type ExportSettings = {
  format: FormatId; quality: number; width: number; height: number;
  resample: 'high' | 'medium' | 'low'; transparent: boolean; matte: string; colors: number;
};

const toBlob = (c: HTMLCanvasElement, mime: string, q?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error(`This browser cannot write ${mime}.`))), mime, q));

/** The flattened image at the export size, with matte when transparency is off. */
export function exportCanvas(doc: Doc, s: Pick<ExportSettings, 'width' | 'height' | 'resample' | 'transparent' | 'matte'>, alpha: boolean): HTMLCanvasElement {
  const full = flatten(doc);
  const c = makeCanvas(s.width, s.height), g = ctx2d(c);
  if (!(alpha && s.transparent)) { g.fillStyle = s.matte; g.fillRect(0, 0, s.width, s.height); }
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = s.resample;
  // big reductions look better in halving steps
  let src: HTMLCanvasElement = full;
  while (s.resample === 'high' && src.width / 2 > s.width && src.height / 2 > s.height) {
    const half = makeCanvas(Math.round(src.width / 2), Math.round(src.height / 2));
    const hg = ctx2d(half); hg.imageSmoothingQuality = 'high'; hg.drawImage(src, 0, 0, half.width, half.height);
    src = half;
  }
  g.drawImage(src, 0, 0, s.width, s.height);
  return c;
}

function bmp(c: HTMLCanvasElement): Blob {
  const { width: w, height: h } = c, px = ctx2d(c).getImageData(0, 0, w, h).data;
  const row = Math.ceil((w * 3) / 4) * 4, size = 54 + row * h;
  const b = new DataView(new ArrayBuffer(size));
  b.setUint8(0, 0x42); b.setUint8(1, 0x4d); b.setUint32(2, size, true); b.setUint32(10, 54, true);
  b.setUint32(14, 40, true); b.setInt32(18, w, true); b.setInt32(22, h, true); b.setUint16(26, 1, true); b.setUint16(28, 24, true);
  b.setUint32(34, row * h, true); b.setInt32(38, 2835, true); b.setInt32(42, 2835, true);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = ((h - 1 - y) * w + x) * 4, o = 54 + y * row + x * 3;
    b.setUint8(o, px[s + 2]); b.setUint8(o + 1, px[s + 1]); b.setUint8(o + 2, px[s]);
  }
  return new Blob([b.buffer], { type: 'image/bmp' });
}

async function ico(c: HTMLCanvasElement): Promise<Blob> {
  const sizes = [16, 32, 48, 64, 128, 256];
  const pngs: Uint8Array[] = [];
  for (const s of sizes) {
    const k = Math.min(s / c.width, s / c.height);
    const sq = makeCanvas(s, s), g = ctx2d(sq);
    g.imageSmoothingQuality = 'high';
    g.drawImage(c, (s - c.width * k) / 2, (s - c.height * k) / 2, c.width * k, c.height * k);
    pngs.push(new Uint8Array(await (await toBlob(sq, 'image/png')).arrayBuffer()));
  }
  const head = 6 + 16 * sizes.length;
  const total = head + pngs.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(total), v = new DataView(out.buffer);
  v.setUint16(2, 1, true); v.setUint16(4, sizes.length, true);
  let off = head;
  sizes.forEach((s, i) => {
    const e = 6 + i * 16;
    out[e] = s >= 256 ? 0 : s; out[e + 1] = s >= 256 ? 0 : s;
    v.setUint16(e + 4, 1, true); v.setUint16(e + 6, 32, true);
    v.setUint32(e + 8, pngs[i].length, true); v.setUint32(e + 12, off, true);
    out.set(pngs[i], off); off += pngs[i].length;
  });
  return new Blob([out], { type: 'image/x-icon' });
}

export async function encode(doc: Doc, s: ExportSettings): Promise<Blob> {
  const f = FORMATS.find((x) => x.id === s.format)!;
  if (f.id === 'psd') {
    const { writePsdFile } = await import('./files');
    return (await writePsdFile(doc)).blob;
  }
  const c = exportCanvas(doc, s, f.alpha);
  switch (f.id) {
    case 'png': return toBlob(c, 'image/png');
    case 'jpeg': case 'webp': return toBlob(c, f.mime, s.quality / 100);
    case 'avif': {
      const b = await toBlob(c, 'image/avif', s.quality / 100);
      if (b.type !== 'image/avif') throw new Error('This browser cannot write AVIF. Try WebP.');
      return b;
    }
    case 'gif': {
      const { GIFEncoder, quantize, applyPalette } = await import('gifenc');
      const data = ctx2d(c).getImageData(0, 0, c.width, c.height).data;
      const palette = quantize(data, Math.max(2, Math.min(256, s.colors)), { format: 'rgba4444', oneBitAlpha: true });
      const index = applyPalette(data, palette, 'rgba4444');
      const enc = GIFEncoder();
      const ti = palette.findIndex((p) => p[3] === 0);
      enc.writeFrame(index, c.width, c.height, { palette, transparent: ti >= 0, transparentIndex: Math.max(0, ti) });
      enc.finish();
      return new Blob([new Uint8Array(enc.bytes())], { type: 'image/gif' });
    }
    case 'tiff': {
      const UTIF = (await import('utif')).default;
      const data = ctx2d(c).getImageData(0, 0, c.width, c.height).data;
      return new Blob([UTIF.encodeImage(data, c.width, c.height)], { type: 'image/tiff' });
    }
    case 'bmp': return bmp(c);
    case 'ico': return ico(c);
    case 'pdf': {
      const { PDFDocument } = await import('pdf-lib');
      const pdf = await PDFDocument.create();
      const jpg = new Uint8Array(await (await toBlob(c, 'image/jpeg', s.quality / 100)).arrayBuffer());
      const img = await pdf.embedJpg(jpg);
      // page size in points from the document resolution; screen-sized documents print at 300 ppi
      const ppi = doc.ppi && doc.ppi > 72 ? doc.ppi : 300;
      const w = (c.width * 72) / ppi, h = (c.height * 72) / ppi;
      pdf.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
      pdf.setTitle(doc.name); pdf.setProducer('ChromaLab Compose');
      return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });
    }
    case 'svg': {
      const png = await toBlob(c, 'image/png');
      const b64 = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(png); });
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${c.width}" height="${c.height}" viewBox="0 0 ${c.width} ${c.height}"><title>${doc.name.replace(/[<&>]/g, '')}</title><image width="${c.width}" height="${c.height}" href="${b64}"/></svg>`;
      return new Blob([svg], { type: 'image/svg+xml' });
    }
  }
}

/** Every raster layer as its own PNG, in a ZIP. */
export async function exportLayers(doc: Doc, opts: { visibleOnly: boolean; trim: boolean }): Promise<Blob> {
  const { zip } = await import('@/lib/export');
  const files: { name: string; blob: Blob }[] = [];
  let i = 0;
  for (const l of [...doc.layers].reverse()) {
    if (l.kind === 'adjust' || (opts.visibleOnly && !l.visible)) continue;
    i++;
    const single: Doc = { ...doc, layers: [{ ...l, visible: true, clip: false }] };
    const c = flatten(single);
    let out = c;
    if (opts.trim) {
      const d = ctx2d(c).getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < 0) continue;
      out = makeCanvas(x1 - x0 + 1, y1 - y0 + 1);
      ctx2d(out).drawImage(c, -x0, -y0);
    }
    const name = `${String(i).padStart(2, '0')} ${l.name}`.replace(/[\\/:*?"<>|]/g, '-');
    files.push({ name: `${name}.png`, blob: await toBlob(out, 'image/png') });
  }
  return zip(files);
}

export const fmtSize = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(2)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

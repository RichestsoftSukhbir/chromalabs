'use client';

// Opening, saving and exporting Compose documents: recent documents live in
// IndexedDB on this device, PSD goes through ag-psd for Photoshop round trips.

import type { Psd, Layer as PsdLayer, BlendMode as PsdBlend } from 'ag-psd';
import { decodeFile } from '@/lib/editor-actions';
import { isRawName } from '@/lib/raw';
import { BLEND_MODES, canvasFrom, ctx2d, docFromImage, filledCanvas, makeCanvas, MAX_EDGE, MAX_PIXELS, renderShape, renderText, uid, DEFAULT_TEXT, type BlendMode, type Doc, type Layer, type LayerGroup, type LayerMask, type Smart, type TextProps } from './doc';
import type { Adjustment } from './adjust';
import { flatten, thumbnail } from './render';

export const OPEN_ACCEPT = 'image/*,.chromalab,.psd,.dng,.cr2,.cr3,.nef,.nrw,.arw,.raf,.orf,.rw2,.rwl,.pef,.srw,.raw,.heic,.heif';

export function checkSize(w: number, h: number) {
  if (w > MAX_EDGE || h > MAX_EDGE || w * h > MAX_PIXELS) throw new Error(`Documents are limited to ${MAX_EDGE} pixels a side and 50 megapixels.`);
}

/** Decodes any supported file into a document. */
export async function openAsDoc(file: File): Promise<Doc> {
  const name = file.name.replace(/\.[^.]+$/, '') || 'Untitled';
  if (/\.psd$/i.test(file.name)) return readPsdFile(file);
  if (/\.chromalab$/i.test(file.name)) return readProjectFile(file);
  let bitmap: ImageBitmap;
  if (/\.(heic|heif)$/i.test(file.name) || /heic|heif/.test(file.type)) {
    const { heicTo } = await import('heic-to');
    const blob = await heicTo({ blob: file, type: 'image/png' });
    bitmap = await createImageBitmap(blob);
  } else bitmap = await decodeFile(file, file.name);
  try {
    checkSize(bitmap.width, bitmap.height);
    return docFromImage(name, bitmap);
  } finally { bitmap.close(); }
}

/** Decodes a file into a canvas, for placing as a layer. */
export async function decodeToCanvas(file: File): Promise<HTMLCanvasElement> {
  if (/\.psd$/i.test(file.name)) return flatten(await readPsdFile(file));
  const bitmap = isRawName(file.name) ? await decodeFile(file, file.name) : await createImageBitmap(file, { imageOrientation: 'from-image', premultiplyAlpha: 'none' });
  try { return canvasFrom(bitmap); } finally { bitmap.close(); }
}

// ---------------------------------------------------------------------------
// PSD

const toPsdBlend = (b: BlendMode) => b.replace('-', ' ') as PsdBlend;
const fromPsdBlend = (b?: PsdBlend): BlendMode => {
  const id = (b ?? 'normal').replace(' ', '-');
  return (BLEND_MODES.some(([m]) => m === id) ? id : 'normal') as BlendMode;
};

/** Our masks keep coverage in alpha; PSD masks are grey. */
function greyMask(m: LayerMask) {
  const c = makeCanvas(m.canvas.width, m.canvas.height), g = ctx2d(c);
  const src = ctx2d(m.canvas).getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < src.data.length; i += 4) { const a = src.data[i + 3]; src.data[i] = src.data[i + 1] = src.data[i + 2] = a; src.data[i + 3] = 255; }
  g.putImageData(src, 0, 0);
  return c;
}
function alphaMask(grey: HTMLCanvasElement) {
  const c = makeCanvas(grey.width, grey.height), g = ctx2d(c);
  const src = ctx2d(grey).getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < src.data.length; i += 4) { const v = src.data[i]; src.data[i] = src.data[i + 1] = src.data[i + 2] = 255; src.data[i + 3] = v; }
  g.putImageData(src, 0, 0);
  return c;
}

const curvePts = (pts: [number, number][]) => pts.map(([input, output]) => ({ input, output }));

function adjustmentToPsd(a: Adjustment): PsdLayer['adjustment'] | null {
  switch (a.kind) {
    case 'brightness': return { type: 'brightness/contrast', brightness: a.brightness, contrast: a.contrast, useLegacy: false };
    case 'levels': return { type: 'levels', channels: [{ shadowInput: a.inBlack, highlightInput: a.inWhite, shadowOutput: a.outBlack, highlightOutput: a.outWhite, midtoneInput: a.gamma }] };
    case 'curves': return { type: 'curves', channels: [curvePts(a.rgb), curvePts(a.r), curvePts(a.g), curvePts(a.b)] };
    case 'exposure': return { type: 'exposure', exposure: a.exposure, offset: a.offset, gamma: a.gamma };
    case 'vibrance': return { type: 'vibrance', vibrance: a.vibrance, saturation: a.saturation };
    case 'hueSat': return { type: 'hue/saturation', colorize: a.colorize, master: { hue: a.hue, saturation: a.saturation, lightness: a.lightness } };
    case 'invert': return { type: 'invert' };
    case 'posterize': return { type: 'posterize', levels: a.levels };
    case 'threshold': return { type: 'threshold', level: a.level };
    case 'colorBalance': {
      const v = (t: [number, number, number]) => ({ cyanRed: t[0], magentaGreen: t[1], yellowBlue: t[2] });
      return { type: 'color balance', shadows: v(a.shadows), midtones: v(a.midtones), highlights: v(a.highlights), preserveLuminosity: a.preserve };
    }
    default: return null;
  }
}

function adjustmentFromPsd(p: NonNullable<PsdLayer['adjustment']>): Adjustment | null {
  const pts = (c?: { input: number; output: number }[]): [number, number][] => (c?.length ? c.map((q) => [q.input, q.output] as [number, number]) : [[0, 0], [255, 255]]);
  switch (p.type) {
    case 'brightness/contrast': return { kind: 'brightness', brightness: p.brightness ?? 0, contrast: p.contrast ?? 0 };
    case 'levels': { const c = p.channels?.[0]; return { kind: 'levels', inBlack: c?.shadowInput ?? 0, inWhite: c?.highlightInput ?? 255, gamma: c?.midtoneInput ?? 1, outBlack: c?.shadowOutput ?? 0, outWhite: c?.highlightOutput ?? 255 }; }
    case 'curves': return { kind: 'curves', rgb: pts(p.channels?.[0]), r: pts(p.channels?.[1]), g: pts(p.channels?.[2]), b: pts(p.channels?.[3]) };
    case 'exposure': return { kind: 'exposure', exposure: p.exposure ?? 0, offset: p.offset ?? 0, gamma: p.gamma ?? 1 };
    case 'vibrance': return { kind: 'vibrance', vibrance: p.vibrance ?? 0, saturation: p.saturation ?? 0 };
    case 'hue/saturation': return { kind: 'hueSat', hue: p.master?.hue ?? 0, saturation: p.master?.saturation ?? 0, lightness: p.master?.lightness ?? 0, colorize: !!p.colorize };
    case 'invert': return { kind: 'invert' };
    case 'posterize': return { kind: 'posterize', levels: p.levels ?? 4 };
    case 'threshold': return { kind: 'threshold', level: p.level ?? 128 };
    case 'color balance': {
      const v = (t?: { cyanRed: number; magentaGreen: number; yellowBlue: number }): [number, number, number] => [t?.cyanRed ?? 0, t?.magentaGreen ?? 0, t?.yellowBlue ?? 0];
      return { kind: 'colorBalance', shadows: v(p.shadows), midtones: v(p.midtones), highlights: v(p.highlights), preserve: p.preserveLuminosity ?? true };
    }
    default: return null;
  }
}

// ---------------------------------------------------------------------------
// text layers in PSD

const hexRgb = (hex: string) => { const n = parseInt(hex.replace('#', ''), 16); return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }; };
const rgbHex = (c: { r?: number; g?: number; b?: number } | undefined) => c && 'r' in c
  ? `#${[c.r ?? 0, c.g ?? 0, c.b ?? 0].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}` : '#000000';

function textToPsd(t: TextProps, x: number, y: number): NonNullable<PsdLayer['text']> {
  return {
    text: t.content.replace(/\n/g, '\r'),
    // Photoshop places point text by its first baseline
    transform: [1, 0, 0, 1, Math.round(x), Math.round(y + t.size)],
    style: {
      font: { name: t.font.replace(/\s+/g, '') }, fontSize: t.size, fillColor: hexRgb(t.color),
      fauxBold: t.weight >= 600, fauxItalic: t.italic, tracking: t.tracking, autoLeading: false, leading: Math.round(t.size * t.leading),
    },
    paragraphStyle: { justification: t.align },
  };
}

function textFromPsd(t: NonNullable<PsdLayer['text']>): TextProps {
  const st = t.style ?? {};
  const scale = t.transform ? Math.hypot(t.transform[0], t.transform[1]) || 1 : 1;
  const size = Math.max(4, Math.round((st.fontSize ?? 24) * scale));
  const known = ['Inter Tight', 'Georgia', 'Times New Roman', 'Arial', 'Helvetica', 'Courier New', 'Impact', 'Trebuchet MS'];
  const raw = st.font?.name ?? 'Inter Tight';
  const font = known.find((f) => f.replace(/\s+/g, '').toLowerCase() === raw.replace(/[-\s].*$|\s+/g, '').toLowerCase()) ?? known.find((f) => raw.toLowerCase().startsWith(f.toLowerCase().replace(/\s+/g, ''))) ?? 'Inter Tight';
  const align = t.paragraphStyle?.justification;
  return {
    ...DEFAULT_TEXT, content: t.text.replace(/\r/g, '\n'), font, size, color: rgbHex(st.fillColor as { r?: number; g?: number; b?: number }),
    weight: st.fauxBold || /bold|black|heavy/i.test(raw) ? 700 : 400, italic: !!st.fauxItalic || /italic/i.test(raw),
    align: align === 'center' || align === 'right' ? align : 'left',
    leading: st.leading && !st.autoLeading ? Math.max(0.6, st.leading / (st.fontSize ?? size)) : 1.2, tracking: st.tracking ?? 0,
  };
}

/** What a PSD export cannot keep editable, shown before saving. */
export function psdLosses(doc: Doc): string[] {
  const out: string[] = [];
  const count = (n: number, one: string, many: string) => n && out.push(`${n} ${n === 1 ? one : many}`);
  count(doc.layers.filter((l) => l.kind === 'pixel' && l.smart).length, 'smart object will be saved as pixels (its original and smart filters are lost)', 'smart objects will be saved as pixels (their originals and smart filters are lost)');
  count(doc.layers.filter((l) => l.kind === 'shape').length, 'shape layer will be saved as pixels', 'shape layers will be saved as pixels');
  count(doc.layers.filter((l) => l.kind === 'adjust' && !adjustmentToPsd(l.adjust)).length, 'adjustment layer has no Photoshop equivalent and will be left out', 'adjustment layers have no Photoshop equivalent and will be left out');
  count(doc.layers.filter((l) => Object.values(l.styles).some(Boolean)).length, 'layer style will be dropped (the layer keeps its pixels)', 'layers will lose their layer styles (they keep their pixels)');
  return out;
}

/** Writes a layered PSD. Returns the file and how many layers could not be represented. */
export async function writePsdFile(doc: Doc): Promise<{ blob: Blob; skipped: number }> {
  const { writePsd } = await import('ag-psd');
  let skipped = 0;
  const children: PsdLayer[] = [];
  const groups = new Map((doc.groups ?? []).map((group) => [group.id, group]));
  const written = new Map<string, PsdLayer[]>();
  function append(layer: Layer, content: PsdLayer) {
    const group = layer.groupId && groups.get(layer.groupId);
    if (!group) { children.push(content); return; }
    let items = written.get(group.id);
    if (!items) {
      items = [];
      written.set(group.id, items);
      children.push({ name: group.name, hidden: !group.visible, blendMode: 'pass through', children: items });
    }
    items.push(content);
  }
  for (const l of doc.layers) {
    const common: PsdLayer = { name: l.name, hidden: !l.visible, opacity: l.opacity / 100, blendMode: toPsdBlend(l.blend), clipping: l.clip };
    if (l.mask) common.mask = { canvas: greyMask(l.mask), left: l.mask.x, top: l.mask.y, disabled: !l.mask.enabled, defaultColor: 0 };
    if (l.kind === 'adjust') {
      const adjustment = adjustmentToPsd(l.adjust);
      if (!adjustment) { skipped++; continue; }
      append(l, { ...common, adjustment });
      continue;
    }
    if (l.kind === 'text') { append(l, { ...common, canvas: l.canvas, left: Math.round(l.x), top: Math.round(l.y), text: textToPsd(l.text, l.x, l.y) }); continue; }
    append(l, { ...common, canvas: l.canvas, left: Math.round(l.x), top: Math.round(l.y) });
  }
  for (const group of groups.values()) if (!written.has(group.id)) children.push({ name: group.name, hidden: !group.visible, children: [] });
  const ppi = doc.ppi ?? 72;
  const psd: Psd = { width: doc.width, height: doc.height, children, canvas: flatten(doc), imageResources: { resolutionInfo: {
    horizontalResolution: ppi, horizontalResolutionUnit: 'PPI', widthUnit: 'Inches', verticalResolution: ppi, verticalResolutionUnit: 'PPI', heightUnit: 'Inches',
  } } };
  // Photoshop redraws the type layers from their text data when the file opens
  const buffer = writePsd(psd, { generateThumbnail: true, invalidateTextLayers: true });
  return { blob: new Blob([buffer], { type: 'image/vnd.adobe.photoshop' }), skipped };
}

export async function readPsdFile(file: Blob & { name?: string }): Promise<Doc> {
  const { readPsd } = await import('ag-psd');
  const psd = readPsd(await file.arrayBuffer(), { skipThumbnail: true });
  checkSize(psd.width, psd.height);
  const layers: Layer[] = [];
  const groups: LayerGroup[] = [];
  const walk = (list: PsdLayer[] | undefined, hiddenParent: boolean, groupId?: string) => {
    for (const p of list ?? []) {
      if (p.children) {
        if (groupId) walk(p.children, hiddenParent || !!p.hidden, groupId);
        else {
          const group = { id: uid(), name: p.name || 'Group', visible: !p.hidden };
          groups.push(group);
          walk(p.children, false, group.id);
        }
        continue;
      }
      const base = {
        id: uid(), name: p.name || `Layer ${layers.length + 1}`, visible: !p.hidden && !hiddenParent, locked: false,
        opacity: Math.round((p.opacity ?? 1) * 100), blend: fromPsdBlend(p.blendMode), clip: !!p.clipping, styles: {},
        mask: null as LayerMask | null, groupId,
      };
      if (p.mask?.canvas) {
        const reveal = (p.mask.defaultColor ?? 0) >= 128;
        const m = alphaMask(p.mask.canvas);
        if (reveal) {
          const full = filledCanvas(psd.width, psd.height, '#fff'), g = ctx2d(full);
          g.clearRect(p.mask.left ?? 0, p.mask.top ?? 0, m.width, m.height);
          g.drawImage(m, p.mask.left ?? 0, p.mask.top ?? 0);
          base.mask = { canvas: full, x: 0, y: 0, enabled: !p.mask.disabled };
        } else base.mask = { canvas: m, x: p.mask.left ?? 0, y: p.mask.top ?? 0, enabled: !p.mask.disabled };
      }
      if (p.adjustment) {
        const adjust = adjustmentFromPsd(p.adjustment);
        if (adjust) layers.push({ ...base, kind: 'adjust', adjust });
        continue;
      }
      if (p.text?.text) {
        const text = textFromPsd(p.text);
        layers.push({ ...base, kind: 'text', text, canvas: renderText(text), x: p.left ?? 0, y: p.top ?? 0 });
        continue;
      }
      if (!p.canvas) continue;
      layers.push({ ...base, kind: 'pixel', canvas: p.canvas, x: p.left ?? 0, y: p.top ?? 0 });
    }
  };
  walk(psd.children, false);
  if (!layers.length && psd.canvas) layers.push({ id: uid(), name: 'Background', visible: true, locked: false, opacity: 100, blend: 'normal', clip: false, styles: {}, mask: null, kind: 'pixel', canvas: psd.canvas, x: 0, y: 0 });
  return { id: uid(), name: (file.name ?? 'Untitled').replace(/\.psd$/i, ''), width: psd.width, height: psd.height, layers, groups, activeId: layers[layers.length - 1]?.id ?? null, selection: null,
    ppi: psd.imageResources?.resolutionInfo ? Math.round(psd.imageResources.resolutionInfo.horizontalResolution * (psd.imageResources.resolutionInfo.horizontalResolutionUnit === 'PPCM' ? 2.54 : 1)) : undefined };
}

// ---------------------------------------------------------------------------
// export

export type ExportFormat = 'png' | 'jpeg' | 'webp';
export async function exportImage(doc: Doc, format: ExportFormat, quality: number, scale: number): Promise<Blob> {
  const c = flatten(doc, { scale, background: format === 'jpeg' ? '#ffffff' : undefined });
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('The browser could not encode this image.'))), `image/${format}`, quality / 100));
}

// ---------------------------------------------------------------------------
// recent documents (IndexedDB)

type StoredSmart = Omit<Smart, 'source'> & { sourceBlob: number };
type StoredLayer = Omit<Layer, 'canvas' | 'mask'> & { canvasBlob?: number; x?: number; y?: number; maskBlob?: number; mask?: Omit<LayerMask, 'canvas'> | null; smart?: StoredSmart };
export type RecentMeta = { id: string; name: string; width: number; height: number; updatedAt: number; layers: number; thumb: Blob };
/** Everything needed to rebuild a document; pixels are PNG blobs referenced by index. */
type Serialized = { id: string; name: string; width: number; height: number; ppi?: number; stored: StoredLayer[]; blobs: Blob[]; activeId: string | null; groups?: LayerGroup[] };
type RecentRecord = RecentMeta & Serialized;

const DB = 'chromalab-compose', STORE = 'docs';
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then((d) => new Promise<T>((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const r = run(t.objectStore(STORE));
    t.oncomplete = () => { resolve(r.result); d.close(); };
    t.onerror = () => { reject(t.error); d.close(); };
  }));
}

const blobCache = new WeakMap<HTMLCanvasElement, Blob>();
async function png(c: HTMLCanvasElement): Promise<Blob> {
  const hit = blobCache.get(c);
  if (hit) return hit;
  const b = await new Promise<Blob>((resolve, reject) => c.toBlob((x) => (x ? resolve(x) : reject(new Error('encode failed'))), 'image/png'));
  blobCache.set(c, b);
  return b;
}

export const RECENTS_EVENT = 'chromalab-compose-recents';

/** Turns a document into plain data plus PNG blobs, keeping every layer editable. */
async function serialize(doc: Doc): Promise<Serialized> {
  const blobs: Blob[] = [];
  const add = async (c: HTMLCanvasElement) => { blobs.push(await png(c)); return blobs.length - 1; };
  const stored: StoredLayer[] = [];
  for (const l of doc.layers) {
    const { mask, ...rest } = l as Layer & { canvas?: HTMLCanvasElement; smart?: Smart };
    const s: StoredLayer = { ...(rest as StoredLayer), mask: mask ? { x: mask.x, y: mask.y, enabled: mask.enabled, linked: mask.linked } : null };
    if ('canvas' in rest && rest.canvas) { s.canvasBlob = await add(rest.canvas); delete (s as { canvas?: unknown }).canvas; }
    if (rest.smart) { const { source, ...smart } = rest.smart; s.smart = { ...smart, sourceBlob: await add(source) }; }
    if (mask) s.maskBlob = await add(mask.canvas);
    stored.push(s);
  }
  return { id: doc.id, name: doc.name, width: doc.width, height: doc.height, ppi: doc.ppi, stored, blobs, activeId: doc.activeId, groups: doc.groups };
}

async function deserialize(rec: Serialized): Promise<Doc> {
  const layers: Layer[] = [];
  for (const s of rec.stored) {
    const { canvasBlob, maskBlob, mask, smart, ...rest } = s;
    const layer = { ...rest, mask: null } as unknown as Layer;
    if (canvasBlob !== undefined) {
      (layer as { canvas: HTMLCanvasElement }).canvas = await blobCanvas(rec.blobs[canvasBlob]);
      // text and shapes re-render so fonts stay crisp
      if (layer.kind === 'text') layer.canvas = renderText(layer.text);
      if (layer.kind === 'shape') layer.canvas = renderShape(layer.shape);
    }
    if (smart && layer.kind === 'pixel') { const { sourceBlob, ...rest2 } = smart; layer.smart = { ...rest2, source: await blobCanvas(rec.blobs[sourceBlob]) }; }
    if (mask && maskBlob !== undefined) layer.mask = { ...mask, canvas: await blobCanvas(rec.blobs[maskBlob]) };
    layers.push(layer);
  }
  return { id: rec.id, name: rec.name, width: rec.width, height: rec.height, ppi: rec.ppi, layers, groups: rec.groups, activeId: rec.activeId, selection: null };
}

export async function saveRecent(doc: Doc): Promise<void> {
  const data = await serialize(doc);
  const thumb = await png(thumbnail(doc, 360));
  const rec: RecentRecord = { ...data, updatedAt: Date.now(), layers: doc.layers.length, thumb };
  await tx('readwrite', (s) => s.put(rec));
  window.dispatchEvent(new Event(RECENTS_EVENT));
}

// ---------------------------------------------------------------------------
// native project file (.chromalab): a ZIP of project.json and PNG layers, fully editable

export const PROJECT_EXT = '.chromalab';

export async function writeProjectFile(doc: Doc): Promise<Blob> {
  const { zipSync, strToU8 } = await import('fflate');
  const data = await serialize(doc);
  const files: Record<string, Uint8Array> = {};
  const { blobs, ...meta } = data;
  for (let i = 0; i < blobs.length; i++) files[`layers/${i}.png`] = new Uint8Array(await blobs[i].arrayBuffer());
  files['project.json'] = strToU8(JSON.stringify({ format: 'chromalab-compose', version: 1, blobs: blobs.length, ...meta }));
  return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' });
}

export async function readProjectFile(file: Blob): Promise<Doc> {
  const { unzipSync, strFromU8 } = await import('fflate');
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  if (!files['project.json']) throw new Error('This is not a ChromaLab project file.');
  const meta = JSON.parse(strFromU8(files['project.json'])) as Omit<Serialized, 'blobs'> & { format: string; blobs: number };
  if (meta.format !== 'chromalab-compose') throw new Error('This is not a ChromaLab project file.');
  const blobs = Array.from({ length: meta.blobs }, (_, i) => {
    const bytes = files[`layers/${i}.png`];
    if (!bytes) throw new Error('The project file is incomplete.');
    return new Blob([new Uint8Array(bytes)], { type: 'image/png' });
  });
  // a fresh id, so opening a copy never overwrites the original in recents
  return deserialize({ ...meta, blobs, id: uid() });
}

export async function listRecents(): Promise<RecentMeta[]> {
  const all = await tx<RecentRecord[]>('readonly', (s) => s.getAll() as IDBRequest<RecentRecord[]>);
  return all.map(({ id, name, width, height, updatedAt, layers, thumb }) => ({ id, name, width, height, updatedAt, layers, thumb })).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteRecent(id: string) {
  await tx('readwrite', (s) => s.delete(id));
  window.dispatchEvent(new Event(RECENTS_EVENT));
}

async function blobCanvas(b: Blob) {
  const bmp = await createImageBitmap(b, { premultiplyAlpha: 'none' });
  try {
    const c = canvasFrom(bmp);
    blobCache.set(c, b);
    return c;
  } finally { bmp.close(); }
}

export async function loadRecent(id: string): Promise<Doc | null> {
  const rec = await tx<RecentRecord | undefined>('readonly', (s) => s.get(id) as IDBRequest<RecentRecord | undefined>);
  return rec ? deserialize(rec) : null;
}

// ---------------------------------------------------------------------------
// hand-over from Develop (client-side navigation keeps module state)

let pending: Doc | null = null;
export function setPending(doc: Doc) { pending = doc; }
export function takePending(): Doc | null { const d = pending; pending = null; return d; }

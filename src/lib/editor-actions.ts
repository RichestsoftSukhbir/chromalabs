'use client';

import { createEngine } from '@/lib/engine/create';
import { useEditor } from '@/store/editor';
import { toast } from '@/components/ui/Toast';
import { ENGINE_VERSION, cloneRecipe, defaultRecipe, fitCropToRotation, frameSize, normalize, pickGroups, type Recipe, type SettingGroupId } from '@/lib/recipe/recipe';
import { loadScene, getScene } from '@/lib/scenes';
import { type ImageSource } from '@/lib/engine/engine';
import { autoStraighten, autoTone, dHash, detectDust, exposureFusion, sharpness, type Pixels } from '@/lib/analysis';
import { decodeRaw, isRawName } from '@/lib/raw';
import { sceneFeatures } from '@/lib/brain';
import { readMeta } from '@/lib/exif';
import * as storage from '@/lib/storage';

export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/tiff'];
export const ACCEPT_ATTR = [...ACCEPTED_TYPES, '.dng', '.cr2', '.cr3', '.nef', '.nrw', '.arw', '.raf', '.orf', '.rw2', '.rwl', '.pef', '.srw', '.3fr', '.iiq', '.x3f', '.raw'].join(',');
export const MAX_FILE_BYTES = 250 * 1024 * 1024;
const MAX_PIXELS = 120_000_000;

export function validateFile(file: File): string | null {
  if (!ACCEPTED_TYPES.includes(file.type) && !isRawName(file.name)) return `${file.name}: not a supported image (JPEG, PNG, WebP, AVIF or camera RAW)`;
  if (file.size > MAX_FILE_BYTES) return `${file.name} is over 250 MB`;
  return null;
}

export async function decodeFile(file: Blob, name = ''): Promise<ImageBitmap> {
  if (isRawName(name || (file as File).name || '')) return (await decodeRaw(file)).bitmap;
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image', premultiplyAlpha: 'none' });
  if (bmp.width * bmp.height > MAX_PIXELS) { bmp.close(); throw new Error('That image is over 120 megapixels'); }
  return bmp;
}

async function fitToGpu(img: ImageBitmap | HTMLCanvasElement): Promise<{ image: ImageSource; scaled: boolean }> {
  const limit = Math.min(useEditor.getState().engine?.maxTex ?? 8192, 16384);
  if (img.width <= limit && img.height <= limit) return { image: img, scaled: false };
  const k = limit / Math.max(img.width, img.height);
  const resized = await createImageBitmap(img, { resizeWidth: Math.floor(img.width * k), resizeHeight: Math.floor(img.height * k), resizeQuality: 'high' });
  return { image: resized, scaled: true };
}

/** Small RGBA copy used for analysis and hashing. */
export function samplePixels(img: CanvasImageSource & { width: number; height: number }, edge = 256): Pixels {
  const k = Math.min(1, edge / Math.max(img.width, img.height));
  const w = Math.max(8, Math.round(img.width * k)), h = Math.max(8, Math.round(img.height * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, w, h);
  return { data: g.getImageData(0, 0, w, h).data, width: w, height: h };
}

function thumbFrom(img: CanvasImageSource & { width: number; height: number }) {
  const k = Math.min(1, 360 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}

/** Imports files into the library without opening them. Returns the new ids. */
export async function importFiles(files: File[], onProgress?: (done: number, total: number) => void): Promise<string[]> {
  const ids: string[] = [];
  let done = 0;
  for (const file of files) {
    const err = validateFile(file);
    if (err) { toast(err, 4000); onProgress?.(++done, files.length); continue; }
    try {
      const raw = isRawName(file.name);
      let bmp: ImageBitmap, meta: storage.PhotoMeta;
      if (raw) ({ bitmap: bmp, meta } = await decodeRaw(file));
      else { bmp = await decodeFile(file, file.name); meta = await readMeta(file); }
      const small = samplePixels(bmp);
      const id = storage.newId(), now = Date.now();
      await storage.putBlob(id, file);
      await storage.putProject({
        id, name: file.name.replace(/\.[^.]+$/, '') || 'Untitled', source: { kind: 'file', fileName: file.name, type: file.type || 'image/x-raw' },
        width: bmp.width, height: bmp.height, recipe: defaultRecipe(), snapshots: [], thumbnail: thumbFrom(bmp),
        engineVersion: ENGINE_VERSION, createdAt: now, updatedAt: now,
        rating: 0, flag: null, label: null, keywords: [], meta, fileSize: file.size, raw,
        dhash: dHash(small), sharpness: sharpness(samplePixels(bmp, 512)), features: sceneFeatures(small),
      });
      bmp.close();
      ids.push(id);
    } catch (e) {
      console.error(e);
      toast(`${file.name} could not be decoded`, 4000);
    }
    onProgress?.(++done, files.length);
  }
  return ids;
}

/** Opens a file as the current project (also adds it to the library). */
export async function openFile(file: File): Promise<string | null> {
  const [id] = await importFiles([file]);
  if (!id) return null;
  return (await openProject(id)) ? id : null;
}

/** Opens a sample photo as a new library project. */
export async function openScene(sceneId: string, opts: { asProject?: boolean; recipe?: Recipe } = {}): Promise<string | null> {
  const scene = getScene(sceneId);
  if (!scene) return null;
  let image: ImageBitmap;
  try { image = await loadScene(sceneId); } catch { toast(`Could not load the ${scene.name} sample`); return null; }
  const id = opts.asProject === false ? null : storage.newId();
  useEditor.getState().setImage(image, { name: scene.name, width: image.width, height: image.height, origW: image.width, origH: image.height, kind: 'scene', sceneId }, { projectId: id, recipe: opts.recipe });
  if (id) {
    const now = Date.now();
    await storage.putProject({
      id, name: scene.name, source: { kind: 'scene', sceneId }, width: image.width, height: image.height,
      recipe: cloneRecipe(useEditor.getState().recipe), snapshots: [], thumbnail: thumbFrom(image), engineVersion: ENGINE_VERSION,
      createdAt: now, updatedAt: now, rating: 0, flag: null, label: null, keywords: ['sample'], meta: { make: scene.camera },
      dhash: dHash(samplePixels(image)), sharpness: sharpness(samplePixels(image, 512)),
    });
    storage.setLastProject(id);
  }
  return id;
}

/** Decodes a project's original (sample, file, RAW or merged result). */
export async function loadSource(p: storage.ProjectRecord): Promise<{ image: ImageSource; origW: number; origH: number; raw: boolean }> {
  if (p.source.kind === 'scene') {
    if (!getScene(p.source.sceneId)) throw new Error('This project used a sample that is no longer available');
    const img = await loadScene(p.source.sceneId);
    return { image: img, origW: img.width, origH: img.height, raw: false };
  }
  const blob = await storage.getBlob(p.id);
  if (!blob) throw new Error('The original file for this project is missing');
  const bmp = await decodeFile(blob, p.source.fileName);
  const { image } = await fitToGpu(bmp);
  return { image, origW: bmp.width, origH: bmp.height, raw: !!p.raw };
}

/** Reopens a saved project. Returns false when it no longer exists or cannot be decoded. */
export async function openProject(id: string): Promise<boolean> {
  const p = await storage.getProject(id);
  if (!p) return false;
  try {
    if (p.raw) toast('Developing RAW file', 1500);
    const { image, origW, origH, raw } = await loadSource(p);
    useEditor.getState().setImage(image, {
      name: p.name, width: image.width, height: image.height, origW, origH, kind: p.source.kind === 'scene' ? 'scene' : 'file',
      sceneId: p.source.kind === 'scene' ? p.source.sceneId : undefined, raw,
    }, { projectId: id, recipe: normalize(p.recipe), snapshots: (p.snapshots ?? []).map((x) => ({ ...x, recipe: normalize(x.recipe) })) });
    storage.setLastProject(id);
    return true;
  } catch (e) {
    toast(e instanceof Error ? e.message : 'This project could not be opened');
    return false;
  }
}

function graded(): string | undefined {
  const { engine, recipe } = useEditor.getState();
  if (!engine?.width) return undefined;
  try {
    engine.setRecipe(recipe);
    const { px, w, h } = engine.renderSmall(360);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer), w, h), 0, 0);
    useEditor.getState().redraw();
    return c.toDataURL('image/jpeg', 0.8);
  } catch { return undefined; }
}

/** Writes the open project's recipe, name, versions and thumbnail. */
export async function saveProjectNow() {
  const s = useEditor.getState();
  if (!s.projectId || !s.source) return;
  const existing = await storage.getProject(s.projectId);
  if (!existing) return;
  await storage.putProject({
    ...existing,
    name: s.name,
    recipe: cloneRecipe(s.recipe),
    snapshots: s.snapshots,
    thumbnail: graded() ?? existing.thumbnail,
    features: existing.features ?? sceneFeatures({ data: s.source.sample.data, width: s.source.sample.width, height: s.source.sample.height }),
    engineVersion: ENGINE_VERSION,
    updatedAt: Date.now(),
  }).catch(() => undefined);
  storage.setLastProject(s.projectId);
}

// ---------- white balance ----------
const srgbToLin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };

/** Solves temp/tint so a linear RGB color becomes neutral under the engine's gain model. */
export function neutralizeTo(R: number, G: number, B: number): { temp: number; tint: number } {
  const t = Math.max(-1, Math.min(1, (B - R) / (0.4 * (R + B) || 1)));
  const ti = Math.max(-1, Math.min(1, (1 - (R * (1 + 0.4 * t)) / (G || 1e-4)) / 0.3));
  return { temp: Math.round(t * 100), tint: Math.round(ti * 100) };
}

export function autoWhiteBalance() {
  const s = useEditor.getState();
  if (!s.source) return;
  const { data } = s.source.sample;
  let R = 0, G = 0, B = 0, n = 0;
  for (let i = 0; i < data.length; i += 16) {
    const mx = Math.max(data[i], data[i + 1], data[i + 2]);
    if (mx > 250 || mx < 8) continue;
    R += srgbToLin(data[i]); G += srgbToLin(data[i + 1]); B += srgbToLin(data[i + 2]); n++;
  }
  if (!n) return;
  const wb = neutralizeTo(R / n, G / n, B / n);
  s.live((r) => { r.temp = wb.temp; r.tint = wb.tint; });
  s.commit('Auto white balance');
  toast('White balance set from the average of the scene');
}

/** x, y are 0..1 source-image coordinates. */
export function pickWhiteBalance(x: number, y: number) {
  const s = useEditor.getState();
  if (!s.source) return;
  const sd = s.source.sample, sx = Math.round(x * (sd.width - 1)), sy = Math.round(y * (sd.height - 1));
  let R = 0, G = 0, B = 0, n = 0;
  for (let yy = sy - 2; yy <= sy + 2; yy++) for (let xx = sx - 2; xx <= sx + 2; xx++) {
    if (xx < 0 || yy < 0 || xx >= sd.width || yy >= sd.height) continue;
    const i = (yy * sd.width + xx) * 4;
    R += srgbToLin(sd.data[i]); G += srgbToLin(sd.data[i + 1]); B += srgbToLin(sd.data[i + 2]); n++;
  }
  if (!n) return;
  const wb = neutralizeTo(R / n, G / n, B / n);
  s.live((r) => { r.temp = wb.temp; r.tint = wb.tint; });
  s.commit('White balance picker');
  s.setPicking(false);
}

// ---------- automatic, non-AI helpers ----------
export function applyAutoTone() {
  const s = useEditor.getState();
  if (!s.source) return;
  const t = autoTone(s.source.sample);
  s.live((r) => Object.assign(r, t));
  s.commit('Auto tone');
  toast('Tone set from the histogram: exposure, contrast and both ends');
}

export function applyAutoStraighten() {
  const s = useEditor.getState();
  if (!s.source) return;
  const angle = autoStraighten(s.source.sample);
  if (!angle) { toast('The horizon already looks level'); return; }
  s.live((r) => {
    r.straighten = angle;
    const [fw, fh] = frameSize(s.source!.width, s.source!.height, r.crop);
    r.crop = fitCropToRotation({ ...r.crop, x: 0, y: 0, w: 1, h: 1 }, angle, fw, fh);
  });
  s.commit('Auto straighten');
  toast(`Rotated ${angle > 0 ? '+' : ''}${angle}° to level the strongest lines`);
}

export function applyDustDetection() {
  const s = useEditor.getState();
  if (!s.source) return;
  const found = detectDust(s.source.sample, 16 - s.recipe.spots.length);
  if (!found.length) { toast('No dust spots found on smooth areas'); return; }
  s.live((r) => {
    for (const d of found) {
      const off = Math.max(0.02, d.r * 3);
      r.spots.push({ id: storage.newId(), kind: 'heal', x: d.x, y: d.y, sx: Math.min(0.98, d.x + off), sy: d.y, r: Math.max(0.006, d.r), feather: 50, opacity: 100 });
    }
  });
  s.commit('Remove dust');
  toast(`Healed ${found.length} spot${found.length > 1 ? 's' : ''}. Drag any source circle to adjust it`);
}

// ---------- library operations ----------
export async function setRecipeFor(ids: string[], fn: (r: Recipe, p: storage.ProjectRecord) => Recipe) {
  const open = useEditor.getState();
  for (const id of ids) {
    const p = await storage.getProject(id);
    if (!p) continue;
    const next = fn(normalize(p.recipe), p);
    await storage.putProject({ ...p, recipe: next, updatedAt: Date.now() });
    if (open.projectId === id) open.replace(next, 'Synced settings');
  }
}

export const syncSettings = (from: Recipe, ids: string[], groups: SettingGroupId[]) => setRecipeFor(ids, (r) => pickGroups(from, r, groups));

/** Re-renders library thumbnails after batch changes. */
export async function refreshThumbnails(ids: string[]) {
  const e = createEngine(document.createElement('canvas'));
  try {
    for (const id of ids) {
      const p = await storage.getProject(id);
      if (!p) continue;
      try {
        const { image } = await loadSource(p);
        e.setImage(image);
        e.setRecipe(normalize(p.recipe));
        const { px, w, h } = e.renderSmall(360);
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer), w, h), 0, 0);
        await storage.putProject({ ...p, thumbnail: c.toDataURL('image/jpeg', 0.8) });
      } catch { /* keep the old thumbnail */ }
    }
  } finally {
    e.dispose();
  }
}

/** Merges bracketed exposures into a new library photo with exposure fusion. */
export async function mergeHdr(ids: string[]): Promise<string | null> {
  if (ids.length < 2) { toast('Select two to five bracketed exposures'); return null; }
  const sources: ImageSource[] = [];
  for (const id of ids.slice(0, 5)) {
    const p = await storage.getProject(id);
    if (p) sources.push((await loadSource(p)).image);
  }
  const w0 = sources[0].width, h0 = sources[0].height;
  const k = Math.min(1, 3000 / Math.max(w0, h0));
  const w = Math.round(w0 * k), h = Math.round(h0 * k);
  const pixels: Pixels[] = sources.map((s) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(s as CanvasImageSource, 0, 0, w, h);
    return { data: g.getImageData(0, 0, w, h).data, width: w, height: h };
  });
  const fused = exposureFusion(pixels);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(fused.buffer as ArrayBuffer), w, h), 0, 0);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
  if (!blob) return null;
  const file = new File([blob], `HDR merge ${new Date().toLocaleDateString()}.png`, { type: 'image/png' });
  const [id] = await importFiles([file]);
  if (id) await storage.updateProject(id, { keywords: ['hdr'], source: { kind: 'merge', fileName: file.name, type: 'image/png' } });
  return id ?? null;
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export const slug = (s: string) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'chromalab';

/** Renders the current edit at full size and opens it in Compose as a layered document. */
export async function sendToCompose(): Promise<boolean> {
  const s = useEditor.getState();
  const engine = s.engine;
  if (!engine || !s.image) return false;
  engine.setRecipe(s.recipe);
  const canvas = await engine.renderToCanvas(engine.outWidth, engine.outHeight);
  const [{ docFromImage }, { setPending }] = await Promise.all([import('@/lib/compose/doc'), import('@/lib/compose/files')]);
  setPending(docFromImage(s.name || 'Photo', canvas));
  return true;
}

'use client';

// AI tools in Compose. Each one runs an on-device model (see src/lib/ai) and falls back
// to the classical method when the model cannot run in this browser.

import { toast } from '@/components/ui/Toast';
import { aiInpaint, estimateDepth, objectMask, prepareObjects } from '@/lib/ai/models';
import { modelAllowed } from '@/lib/segment';
import { boxBlur, otsu, type Img, type SoftMask } from '@/lib/vision';
import {
  busy, contentAwareSelection, cropTo, depthBlur as classicDepthBlur, docImg, editable, findSubject, need, pixelEdit, setSelection, subjectImg, toSel,
} from './actions';
import { activeLayer, canvasFromPixels, cloneCanvas, ctx2d, isRaster, makeCanvas, pixelLayer, replaceLayer, uniqueName, type Doc, type Layer } from './doc';
import { flatten } from './render';
import { decontaminate } from './edges';
import { bounds as selBounds, expand, type SelectMode } from './selection';
import { useCompose } from './store';
import { useComposeUI } from './ui';

const S = () => useCompose.getState();
const status = (label: string) => (p: number) => S().setBusy(p < 100 ? `${label}, downloading the AI model ${Math.round(p)}% (once only)` : `${label}…`);

// ---------------------------------------------------------------------------
// AI object select: hover to preview, click to select

const keys = new WeakMap<Doc['layers'], string>();
let keyCount = 0;
/** One key per version of the image, so the AI sees the picture as it is now. */
export function objectKey(d: Doc) {
  let k = keys.get(d.layers);
  if (!k) { k = `img${++keyCount}`; keys.set(d.layers, k); }
  return `${k}:${d.width}x${d.height}`;
}

/** Analyses the current image once; after that, hovering finds objects almost instantly. */
export async function prepareAiSelect(): Promise<string | null> {
  const d = S().doc;
  if (!d) return null;
  const key = objectKey(d);
  try {
    await busy('AI is analysing the image', () => prepareObjects(key, docImg(d), status('AI is analysing the image')));
    return key;
  } catch {
    return null;
  }
}

/** Mask of the object under a document point, at document size, or null when nothing is found. */
export async function aiObjectAt(key: string, points: { x: number; y: number; label: 0 | 1 }[], maxEdge = Infinity): Promise<SoftMask | null> {
  const d = S().doc;
  if (!d || !points.length) return null;
  const k = Math.min(1, maxEdge / Math.max(d.width, d.height));
  try {
    const m = await objectMask(key, points.map((p) => ({ x: p.x / d.width, y: p.y / d.height, label: p.label })),
      Math.max(1, Math.round(d.width * k)), Math.max(1, Math.round(d.height * k)));
    return m.score > 0.4 ? m : null;
  } catch {
    return null;
  }
}

export async function aiSelectObject(key: string, points: { x: number; y: number; label: 0 | 1 }[], mode: SelectMode) {
  const d = need();
  const m = await aiObjectAt(key, points);
  if (!m) { toast('No object found there. Try clicking nearer its middle.'); return; }
  setSelection(toSel(m, d), 'AI object select', mode);
}

// ---------------------------------------------------------------------------
// AI remove: generative fill of a selection or a brushed area

/** Removes what is inside `hole` (or the selection) and fills it in to match the scene. */
export async function aiRemove(hole?: Uint8Array, label = 'AI remove') {
  const d = need();
  const holeMask = hole ?? (d.selection ? (() => {
    const s = expand(d.selection!, 4), h = new Uint8Array(s.data.length);
    for (let i = 0; i < h.length; i++) h[i] = s.data[i] > 24 ? 1 : 0;
    return h;
  })() : null);
  if (!holeMask) { toast('Select or brush over what you want removed.'); return; }
  const l = editable(d, 'remove from');
  if (!l) return;
  let ok = false;
  await busy('AI is removing it', async () => {
    try {
      const img = docImg(d, S().opts.sampleAll);
      const out = await aiInpaint(img, holeMask, status('AI is removing it'));
      const patch = canvasFromPixels(out, d.width, d.height);
      // keep only the filled area so the rest of the layer is untouched
      const holeC = makeCanvas(d.width, d.height);
      const hp = new Uint8ClampedArray(d.width * d.height * 4);
      const grown = new Uint8Array(holeMask);
      // the fill is feathered past the hole edge; keep every pixel it changed
      for (let i = 0; i < grown.length; i++) if (out[i * 4] !== img.data[i * 4] || out[i * 4 + 1] !== img.data[i * 4 + 1] || out[i * 4 + 2] !== img.data[i * 4 + 2]) grown[i] = 1;
      for (let i = 0; i < grown.length; i++) if (grown[i]) hp[i * 4 + 3] = 255;
      ctx2d(holeC).putImageData(new ImageData(hp, d.width, d.height), 0, 0);
      const pg = ctx2d(patch);
      pg.globalCompositeOperation = 'destination-in'; pg.drawImage(holeC, 0, 0);
      const c = cloneCanvas(l.canvas);
      ctx2d(c).drawImage(patch, -l.x, -l.y);
      S().commit({ ...replaceLayer(d, l.id, { ...l, canvas: c }), selection: hole ? d.selection : null }, label);
      ok = true;
    } catch (e) {
      toast(`AI remove could not run here (${e instanceof Error ? e.message : String(e)}). Used content-aware fill instead.`);
    }
  });
  if (!ok) await contentAwareSelection(holeMask, label);
}

/** Removes every area painted with the AI remove brush, each target filled on its own. */
export async function removePainted() {
  const ui = useComposeUI.getState(), m = ui.removeMask, d = S().doc;
  if (!m || !d) return;
  const px = ctx2d(m).getImageData(0, 0, m.width, m.height).data;
  const hole = new Uint8Array(m.width * m.height);
  let any = false;
  for (let i = 0; i < hole.length; i++) if (px[i * 4 + 3] > 16) { hole[i] = 1; any = true; }
  ui.setRemoveMask(null);
  if (!any) return;
  await aiRemove(hole, 'AI remove');
}

// ---------------------------------------------------------------------------
// AI depth

const depthCache = new WeakMap<object, SoftMask>();

/** Depth of the active layer's pixels (1 = near). Cached per layer version. */
async function layerDepth(e: { l: { canvas: HTMLCanvasElement }; px: ImageData }, label: string): Promise<SoftMask> {
  const hit = depthCache.get(e.l.canvas);
  if (hit && hit.width === e.px.width && hit.height === e.px.height) return hit;
  const img: Img = { data: e.px.data, width: e.px.width, height: e.px.height };
  const raw = await estimateDepth(img, status(label));
  // light smoothing removes speckle without blurring object edges much
  const r = Math.max(1, Math.round(Math.max(img.width, img.height) / 900));
  const soft = { data: boxBlur(raw.data, raw.width, raw.height, r), width: raw.width, height: raw.height };
  depthCache.set(e.l.canvas, soft);
  return soft;
}

const subjectCache = new WeakMap<object, SoftMask>();

/** Subject of the active layer's pixels from the cutout model. Cached per layer version. */
async function layerSubject(e: { l: { canvas: HTMLCanvasElement }; px: ImageData }): Promise<SoftMask | null> {
  const hit = subjectCache.get(e.l.canvas);
  if (hit && hit.width === e.px.width && hit.height === e.px.height) return hit;
  try {
    const m = await findSubject({ data: e.px.data, width: e.px.width, height: e.px.height }, await modelAllowed());
    let on = 0;
    for (let i = 0; i < m.data.length; i += 7) if (m.data[i] > 0.5) on++;
    // nothing found, or the "subject" is the whole frame: treat the picture as having no subject
    const share = on / (m.data.length / 7);
    if (share < 0.01 || share > 0.9) return null;
    subjectCache.set(e.l.canvas, m);
    return m;
  } catch {
    return null;
  }
}

/** Depth the lens should focus on: the subject's typical depth, or the nearest large area. */
function focusDepth(depth: SoftMask, subject: SoftMask | null) {
  if (subject) {
    const vals: number[] = [];
    for (let i = 0; i < depth.data.length; i += 3) if (subject.data[i] > 0.6) vals.push(depth.data[i]);
    if (vals.length > 50) { vals.sort((x, y) => x - y); return vals[Math.floor(vals.length * 0.5)]; }
  }
  const sorted = Float32Array.from(depth.data).sort();
  return sorted[Math.floor(sorted.length * 0.85)];
}

// gamma 2.2 tables: blurring in linear light makes highlights bloom into bokeh like real glass
const TO_LIN = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2));
const toGamma = (v: number) => 255 * Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2);

/** Points spread evenly over a disc, the shape of an open aperture. */
function apertureTaps(n: number) {
  const taps: [number, number][] = [];
  for (let i = 0; i < n; i++) { const r = Math.sqrt((i + 0.5) / n), a = i * 2.39996323; taps.push([r * Math.cos(a), r * Math.sin(a)]); }
  return taps;
}

/**
 * Disc blur of premultiplied linear RGB at a reduced size. `wt` keeps the in-focus subject from
 * bleeding into the blurred background, which is what removes the halo around people.
 */
function discBlur(lin: Float32Array, wt: Float32Array, w: number, h: number, radius: number) {
  const taps = apertureTaps(radius < 3 ? 24 : radius < 8 ? 48 : 80).map(([x, y]) => [Math.round(x * radius), Math.round(y * radius)]);
  const out = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, ws = 0, r0 = 0, g0 = 0, b0 = 0;
    for (const [dx, dy] of taps) {
      const xx = Math.min(w - 1, Math.max(0, x + dx)), yy = Math.min(h - 1, Math.max(0, y + dy)), j = yy * w + xx, k = wt[j];
      r += lin[j * 3] * k; g += lin[j * 3 + 1] * k; b += lin[j * 3 + 2] * k; ws += k;
      r0 += lin[j * 3]; g0 += lin[j * 3 + 1]; b0 += lin[j * 3 + 2];
    }
    const o = (y * w + x) * 4, n = taps.length;
    // deep inside the subject there is no background to sample, so fall back to a plain blur
    const mix = Math.min(1, ws / (n * 0.15));
    out[o] = mix * (r / Math.max(1e-6, ws)) + (1 - mix) * (r0 / n);
    out[o + 1] = mix * (g / Math.max(1e-6, ws)) + (1 - mix) * (g0 / n);
    out[o + 2] = mix * (b / Math.max(1e-6, ws)) + (1 - mix) * (b0 / n);
  }
  return out;
}

/**
 * AI lens blur, like a fast lens on a DSLR: the subject stays sharp, the background melts away
 * more the farther it is behind the focus plane, and bright spots bloom into bokeh.
 * `focus` is 0..100 (far to near) or null to focus on the subject the AI finds.
 */
export async function aiDepthBlur(amount: number, focus: number | null, range: number, preview = false) {
  const e = pixelEdit('blur');
  if (!e) return;
  try {
    await busy('AI is estimating depth', async () => {
      const depth = await layerDepth(e, 'AI is estimating depth');
      const subject = focus === null ? await layerSubject(e) : null;
      const { data, width: w, height: h } = e.px;
      const f = focus === null ? focusDepth(depth, subject) : focus / 100;
      const span = Math.max(0.02, range / 100);

      // how out of focus each pixel is, 0..1; the subject itself is held sharp
      const coc = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) {
        const d = depth.data[i];
        // things behind the focus plane blur more than things in front, as with real lenses
        const off = d < f ? (f - d - span / 2) / (span * 2.2) : (d - f - span / 2) / (span * 3);
        let t = Math.max(0, Math.min(1, off));
        t = t * t * (3 - 2 * t);
        if (subject) t *= 1 - Math.min(1, subject.data[i] * 1.15);
        coc[i] = t;
      }

      // work small: the blurred layers are smooth, so they scale back up without visible loss
      const scale = Math.max(1, amount / 10);
      const sw = Math.max(1, Math.round(w / scale)), sh = Math.max(1, Math.round(h / scale));
      const lin = new Float32Array(sw * sh * 3), wt = new Float32Array(sw * sh);
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
        const sx = Math.min(w - 1, Math.floor((x + 0.5) * w / sw)), sy = Math.min(h - 1, Math.floor((y + 0.5) * h / sh)), i = sy * w + sx, j = y * sw + x;
        lin[j * 3] = TO_LIN[data[i * 4]]; lin[j * 3 + 1] = TO_LIN[data[i * 4 + 1]]; lin[j * 3 + 2] = TO_LIN[data[i * 4 + 2]];
        // only out-of-focus pixels feed the blur, so sharp edges do not smear outward
        wt[j] = 0.02 + coc[i];
      }
      const radii = [amount / 3, (amount * 2) / 3, amount].map((r) => Math.max(1, r / scale));
      const levels = radii.map((r) => discBlur(lin, wt, sw, sh, r));

      const sample = (lv: Float32Array, x: number, y: number, c: number) => {
        const fx = Math.max(0, Math.min(sw - 1, (x + 0.5) * sw / w - 0.5)), fy = Math.max(0, Math.min(sh - 1, (y + 0.5) * sh / h - 0.5));
        const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
        const a = lv[(y0 * sw + x0) * 4 + c], b = lv[(y0 * sw + x1) * 4 + c], cc = lv[(y1 * sw + x0) * 4 + c], dd = lv[(y1 * sw + x1) * 4 + c];
        return (a * (1 - ax) + b * ax) * (1 - ay) + (cc * (1 - ax) + dd * ax) * ay;
      };
      const out = new Uint8ClampedArray(data);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, t = coc[i] * 3;
        if (t <= 0.01) continue;
        const lo = Math.floor(t), k = t - lo;
        for (let c = 0; c < 3; c++) {
          const a = lo === 0 ? TO_LIN[data[i * 4 + c]] : sample(levels[lo - 1], x, y, c);
          const b = sample(levels[Math.min(2, lo)], x, y, c);
          out[i * 4 + c] = toGamma(a + (b - a) * k);
        }
      }
      if (preview) e.preview(out); else { S().setOv({}); e.commit(out, 'AI lens blur'); }
    });
  } catch {
    await classicDepthBlur(amount, 60, preview);
  }
}

/** AI fog: haze that thickens with distance. */
export async function aiFog(density: number, color: string, preview = false) {
  const e = pixelEdit('add fog to');
  if (!e) return;
  await busy('AI is estimating depth', async () => {
    const depth = await layerDepth(e, 'AI is estimating depth');
    const n = parseInt(color.slice(1), 16), fog = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    const { data } = e.px, out = new Uint8ClampedArray(data);
    for (let i = 0; i < depth.data.length; i++) {
      const a = Math.min(0.95, (density / 100) * Math.pow(1 - depth.data[i], 1.4));
      for (let c = 0; c < 3; c++) out[i * 4 + c] = data[i * 4 + c] + (fog[c] - data[i * 4 + c]) * a;
    }
    if (preview) e.preview(out); else { S().setOv({}); e.commit(out, 'AI fog'); }
  });
}

/** AI relight: a new light from `angle` degrees, shaped by the scene's depth. */
export async function aiRelight(angle: number, strength: number, warmth: number, preview = false) {
  const e = pixelEdit('relight');
  if (!e) return;
  await busy('AI is estimating depth', async () => {
    const depth = await layerDepth(e, 'AI is estimating depth');
    const { data, width: w, height: h } = e.px, out = new Uint8ClampedArray(data);
    const d = boxBlur(depth.data, w, h, Math.max(2, Math.round(Math.max(w, h) / 300)));
    const rad = (angle * Math.PI) / 180;
    const L = [Math.cos(rad), -Math.sin(rad), 0.7], ln = Math.hypot(L[0], L[1], L[2]);
    const lx = L[0] / ln, ly = L[1] / ln, lz = L[2] / ln;
    const k = Math.max(w, h) * 1.5, s = strength / 100;
    const warm = [1 + warmth / 250, 1, 1 - warmth / 250];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const dx = (d[y * w + Math.min(w - 1, x + 1)] - d[y * w + Math.max(0, x - 1)]) * k;
      const dy = (d[Math.min(h - 1, y + 1) * w + x] - d[Math.max(0, y - 1) * w + x]) * k;
      const nl = Math.hypot(dx, dy, 1);
      const lambert = (-dx * lx - dy * ly + lz) / nl - lz;
      const gain = 1 + s * (lambert * 1.6 + (d[i] - 0.5) * 0.35);
      for (let c = 0; c < 3; c++) out[i * 4 + c] = data[i * 4 + c] * gain * (gain > 1 ? warm[c] : 1);
    }
    if (preview) e.preview(out); else { S().setOv({}); e.commit(out, 'AI relight'); }
  });
}

/** Selects the near or far part of the scene by depth. */
export async function aiSelectDepth(which: 'near' | 'far', mode: SelectMode = 'new') {
  const d = need();
  await busy('AI is estimating depth', async () => {
    const img = docImg(d);
    const depth = await estimateDepth(img, status('AI is estimating depth'));
    const t = otsu(depth.data);
    const soft = new Float32Array(depth.data.length);
    for (let i = 0; i < soft.length; i++) {
      const v = Math.max(0, Math.min(1, (depth.data[i] - (t - 0.04)) / 0.08));
      soft[i] = which === 'near' ? v : 1 - v;
    }
    setSelection(toSel({ data: soft, width: d.width, height: d.height }, d), which === 'near' ? 'AI select foreground' : 'AI select background', mode);
  });
}

// ---------------------------------------------------------------------------
// AI crop to subject

/** Crops around the main subject with breathing room, keeping the subject off-centre slightly upward. */
export async function aiCropToSubject(pad = 12) {
  const d = need();
  const useModel = await modelAllowed();
  await busy('AI is finding the subject', async () => {
    const m = await findSubject(subjectImg(d), useModel);
    const b = selBounds(toSel(m, d));
    if (!b) { toast('No clear subject was found.'); return; }
    const px = (b.w * pad) / 100, py = (b.h * pad) / 100;
    const x = Math.max(0, b.x - px), y = Math.max(0, b.y - py * 1.4);
    const w = Math.min(d.width - x, b.w + px * 2), h = Math.min(d.height - y, b.h + py * 2.2);
    cropTo({ x, y, w, h });
  });
}

// ---------------------------------------------------------------------------
// AI backgrounds after a cutout

export type BackdropKind = 'studio' | 'color' | 'gradient' | 'blur' | 'none';
export type Backdrop = { kind: BackdropKind; color: string; color2: string; blur: number; shadow: number };

/** Pixels of a layer with its mask applied, in document space. */
function layerAlpha(d: Doc, l: Layer & { canvas: HTMLCanvasElement; x: number; y: number }) {
  const c = makeCanvas(d.width, d.height), g = ctx2d(c);
  g.drawImage(l.canvas, l.x, l.y);
  if (l.mask?.enabled) {
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(l.mask.canvas, l.mask.x ?? 0, l.mask.y ?? 0);
  }
  return c;
}

/** Puts a new background (and an optional contact shadow) behind the cut-out layer. */
export function aiBackground(b: Backdrop) {
  const d = need(), l = activeLayer(d);
  if (!l || !isRaster(l)) { toast('Select the cut-out layer first.'); return; }
  const W = d.width, H = d.height;
  const added: Layer[] = [];
  if (b.kind !== 'none') {
    const bg = makeCanvas(W, H), g = ctx2d(bg);
    if (b.kind === 'color') { g.fillStyle = b.color; g.fillRect(0, 0, W, H); }
    if (b.kind === 'gradient') {
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, b.color); grad.addColorStop(1, b.color2);
      g.fillStyle = grad; g.fillRect(0, 0, W, H);
    }
    if (b.kind === 'studio') {
      // a lit sweep: brighter behind the subject, falling off to the edges and floor
      g.fillStyle = b.color2; g.fillRect(0, 0, W, H);
      const grad = g.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.max(W, H) * 0.75);
      grad.addColorStop(0, b.color); grad.addColorStop(1, b.color2);
      g.fillStyle = grad; g.fillRect(0, 0, W, H);
    }
    if (b.kind === 'blur') {
      // the original photo, unmasked and blurred, so the scene stays but stops competing
      g.filter = `blur(${Math.max(2, (b.blur / 100) * Math.max(W, H) * 0.04)}px)`;
      g.drawImage(l.canvas, l.x, l.y);
      g.filter = 'none';
    }
    added.push(pixelLayer(uniqueName(d, 'AI background'), bg));
  }
  if (b.shadow > 0) {
    const cut = layerAlpha(d, l), sh = makeCanvas(W, H), g = ctx2d(sh);
    // silhouette squashed onto the floor below the subject, softened
    const px = ctx2d(cut).getImageData(0, 0, W, H).data;
    let bottom = 0;
    for (let y = H - 1; y >= 0 && !bottom; y--) for (let x = 0; x < W; x += 2) if (px[(y * W + x) * 4 + 3] > 64) { bottom = y; break; }
    g.filter = `blur(${Math.max(3, Math.round(Math.max(W, H) / 120))}px) brightness(0)`;
    g.globalAlpha = b.shadow / 100;
    g.setTransform(1, 0, -0.35, 0.18, bottom * 0.35 * 0.18, bottom * (1 - 0.18));
    g.drawImage(cut, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    // a tight contact shadow right under the feet
    g.filter = `blur(${Math.max(2, Math.round(Math.max(W, H) / 300))}px) brightness(0)`;
    g.globalAlpha = Math.min(1, (b.shadow / 100) * 1.2);
    g.setTransform(1, 0, 0, 0.05, 0, bottom * 0.95 + 2);
    g.drawImage(cut, 0, 0);
    added.push({ ...pixelLayer(uniqueName(d, 'AI shadow'), sh), blend: 'multiply' });
  }
  if (!added.length) return;
  const at = d.layers.findIndex((x) => x.id === l.id);
  const layers = [...d.layers];
  layers.splice(at, 0, ...added);
  S().commit({ ...d, layers, activeId: l.id }, 'AI background');
}

/** Composite of the document, used by previews that need the whole picture. */
export const composite = (d: Doc) => flatten(d);

// ---------------------------------------------------------------------------
// AI clean edges: removes the old background's colour from a cut-out's soft edges

/** Layer > AI clean edges: decontaminates the active masked layer. */
export function aiCleanEdges(amount = 100) {
  const d = need(), l = activeLayer(d);
  if (!l || !isRaster(l) || !l.mask) { toast('Select a cut-out layer with a mask first.'); return; }
  if (l.kind === 'pixel' && l.smart) { toast(`${l.name} is a smart object. Rasterize it first to clean its edges.`); return; }
  const c = decontaminate(l.canvas, l.x, l.y, l.mask, amount / 100);
  S().commit(replaceLayer(d, l.id, { kind: 'pixel', canvas: c } as Partial<Layer>), 'AI clean edges');
}

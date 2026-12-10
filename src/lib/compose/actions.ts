'use client';

// Every menu command in Compose. Each reads the current document from the store,
// builds a new one and commits it as a single history step.

import { toast } from '@/components/ui/Toast';
import { autoLevels, colorRange, contentAwareFill, labStats, selectFocus, selectSkin, selectSky, selectSubject, smoothPreservingEdges, transferColor, type Img, type SoftMask } from '@/lib/vision';
import { applyAdjustment, defaultAdjustment, labelOf, runFilter, type AdjustKind, type Adjustment, type FilterId } from './adjust';
import {
  activeLayer, adjustLayer, canvasFromPixels, cloneCanvas, contentBounds, coverDoc, ctx2d, filledCanvas, insertAbove, isRaster, makeCanvas, maskCanvas,
  pixelLayer, pixelsOf, rasterize, replaceLayer, revealAllMask, uid, uniqueName, type Doc, type Layer, type LayerGroup, type PixelLayer, type RasterLayer, type Selection,
} from './doc';
import { flatten } from './render';
import { isSmart, makeSmart, renderSmart, transformSmart, withSmart } from './smart';
import { decontaminate } from './edges';
import { allSel, bounds as selBounds, border, combine, expand, feather, fromFloat, invert, selCanvas, selFromPath, smooth, wand as wandSel, type SelectMode } from './selection';
import { tracePath } from './path';
import { useComposeUI, type PenPath } from './ui';
import { useCompose } from './store';
import { modelAllowed, segmentForeground } from '@/lib/segment';
import { usePro } from '@/lib/billing/use-pro';

/** Free users get the standard detector; Pro runs it larger with more refinement passes. */
const quality = () => (usePro.getState().status === 'pro' ? 'high' as const : 'basic' as const);

const S = () => useCompose.getState();
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));

export function current(): Doc | null { return S().doc; }

export function need(): Doc {
  const d = S().doc;
  if (!d) throw new Error('No document is open.');
  return d;
}

/** Runs heavy work with a busy label, reporting errors as toasts. */
export async function busy<T>(label: string, fn: () => T | Promise<T>): Promise<T | undefined> {
  S().setBusy(label);
  await frame();
  try { return await fn(); }
  catch (e) { toast(e instanceof Error ? e.message : String(e)); return undefined; }
  finally { S().setBusy(''); }
}

function activeRaster(d: Doc, verb: string): RasterLayer | null {
  const l = activeLayer(d);
  if (!l) { toast(`Choose a layer to ${verb}.`); return null; }
  if (!isRaster(l)) { toast(`${labelOf(l.adjust.kind)} is an adjustment layer. Choose a pixel layer to ${verb}.`); return null; }
  if (l.locked) { toast(`${l.name} is locked.`); return null; }
  return l;
}

/** Pixel layer covering the document, ready for an edit. Text and shapes are rasterized. */
export function editable(d: Doc, verb: string): PixelLayer | null {
  const l = activeRaster(d, verb);
  if (isSmart(l)) { toast(`${l.name} is a smart object. Filters are added as smart filters; to ${verb} its pixels directly, rasterize it first (Layer > Rasterize).`); return null; }
  return l ? coverDoc(d, rasterize(l)) : null;
}

/** Replace a layer's pixels, keeping only the selected part of the change. */
function withSelection(before: HTMLCanvasElement, after: HTMLCanvasElement, x: number, y: number, sel: Selection | null) {
  if (!sel) return after;
  const out = cloneCanvas(before), g = ctx2d(out);
  const masked = cloneCanvas(after), mg = ctx2d(masked);
  mg.globalCompositeOperation = 'destination-in';
  mg.drawImage(selCanvas(sel), -x, -y);
  // remove the selected part of the original, then add the changed pixels
  g.globalCompositeOperation = 'destination-out';
  g.drawImage(selCanvas(sel), -x, -y);
  g.globalCompositeOperation = 'source-over';
  g.drawImage(masked, 0, 0);
  return out;
}

// ---------------------------------------------------------------------------
// layers

export function newLayer() {
  const d = need();
  const l = pixelLayer(uniqueName(d, 'Layer'), makeCanvas(d.width, d.height));
  S().commit(insertAbove(d, l), 'New layer');
}

export function duplicateLayer() {
  const d = need(), l = activeLayer(d);
  if (!l) return;
  const copy = { ...l, id: crypto.randomUUID(), name: `${l.name} copy` } as Layer;
  if (isRaster(copy)) (copy as RasterLayer).canvas = cloneCanvas((l as RasterLayer).canvas);
  if (copy.mask) copy.mask = { ...copy.mask, canvas: cloneCanvas(copy.mask.canvas) };
  S().commit(insertAbove(d, copy, l.id), 'Duplicate layer');
}

export function deleteLayer(id = need().activeId) {
  const d = need();
  if (d.layers.length <= 1) { toast('A document needs at least one layer.'); return; }
  const at = d.layers.findIndex((l) => l.id === id);
  if (at < 0) return;
  const layers = d.layers.filter((l) => l.id !== id);
  S().commit({ ...d, layers, activeId: layers[Math.max(0, at - 1)].id }, 'Delete layer');
}

/**
 * Moves a layer by dx, dy as Photoshop does: linked masks move with it; when unlinked,
 * only the pixels move, or only the mask when the mask is the edit target.
 */
export function moveOffsets(l: Layer, x0: number, y0: number, mx0: number, my0: number, dx: number, dy: number, maskTarget: boolean): Partial<Layer> {
  const linked = l.mask?.linked !== false;
  const movePixels = linked || !maskTarget, moveMask = !!l.mask && (linked || maskTarget);
  return {
    ...(isRaster(l) && movePixels ? { x: x0 + dx, y: y0 + dy } : {}),
    mask: l.mask ? { ...l.mask, x: moveMask ? mx0 + dx : l.mask.x, y: moveMask ? my0 + dy : l.mask.y } : null,
  } as Partial<Layer>;
}

export function toggleMaskLink(id: string) {
  const d = need(), l = d.layers.find((x) => x.id === id);
  if (!l?.mask) return;
  const linked = l.mask.linked === false;
  S().commit(replaceLayer(d, id, { mask: { ...l.mask, linked } }), linked ? 'Link mask' : 'Unlink mask');
}

export function setActive(id: string) { const d = need(); if (d.activeId !== id) S().patch({ ...d, activeId: id }); }

export function updateLayer(id: string, patch: Partial<Layer>, label: string) {
  S().commit(replaceLayer(need(), id, patch), label);
}

export function moveLayer(id: string, to: number, targetGroup?: string | null) {
  const d = need();
  const from = d.layers.findIndex((l) => l.id === id);
  if (from < 0) return;
  const layers = [...d.layers];
  const [l] = layers.splice(from, 1);
  const at = Math.max(0, Math.min(layers.length, to));
  const groupId = targetGroup !== undefined ? targetGroup ?? undefined :
    layers[at - 1]?.groupId === layers[at]?.groupId ? layers[at]?.groupId : l.groupId === layers[at - 1]?.groupId || l.groupId === layers[at]?.groupId ? l.groupId : undefined;
  if (from === at && l.groupId === groupId) return;
  layers.splice(at, 0, { ...l, groupId });
  S().commit({ ...d, layers }, 'Reorder layers');
}

/**
 * Drops a layer just above or below another one in the stack (as seen in the Layers
 * panel, top first), taking on that layer's group.
 */
export function placeLayer(id: string, targetId: string, where: 'above' | 'below') {
  const d = need();
  if (id === targetId) return;
  const moving = d.layers.find((l) => l.id === id), target = d.layers.find((l) => l.id === targetId);
  if (!moving || !target) return;
  const rest = d.layers.filter((l) => l.id !== id);
  const t = rest.findIndex((l) => l.id === targetId);
  // the array runs bottom to top, so "above" means after the target
  rest.splice(where === 'above' ? t + 1 : t, 0, { ...moving, groupId: target.groupId });
  if (rest.every((l, i) => l === d.layers[i])) return;
  S().commit({ ...d, layers: rest, activeId: id }, 'Move layer');
}

export function createGroup(layerId?: string) {
  const d = need(), groups = d.groups ?? [];
  const names = new Set(groups.map((group) => group.name));
  let n = 1;
  while (names.has(`Group ${n}`)) n++;
  const group: LayerGroup = { id: uid(), name: `Group ${n}`, visible: true };
  if (layerId && !d.layers.some((l) => l.id === layerId)) return;
  const next = [...d.layers];
  const at = next.findIndex((layer) => layer.id === layerId);
  if (at >= 0) {
    const [layer] = next.splice(at, 1);
    const after = layer.groupId ? next.findLastIndex((item) => item.groupId === layer.groupId) + 1 : at;
    next.splice(after || at, 0, { ...layer, groupId: group.id });
  }
  S().commit({ ...d, layers: next, groups: [...groups, group], activeId: layerId ?? d.activeId }, layerId ? 'Group layer' : 'New group');
}

export function groupLayer(layerId: string, groupId: string) {
  const d = need(), layer = d.layers.find((l) => l.id === layerId);
  if (!layer || layer.groupId === groupId || !d.groups?.some((g) => g.id === groupId)) return;
  const layers = d.layers.filter((l) => l.id !== layerId);
  const at = layers.findLastIndex((l) => l.groupId === groupId);
  layers.splice(at < 0 ? layers.length : at + 1, 0, { ...layer, groupId });
  S().commit({ ...d, layers, activeId: layerId }, 'Move layer into group');
}

export function updateGroup(id: string, patch: Partial<Pick<LayerGroup, 'name' | 'visible'>>) {
  const d = need();
  S().commit({ ...d, groups: d.groups?.map((g) => g.id === id ? { ...g, ...patch } : g) }, patch.name ? 'Rename group' : 'Toggle group visibility');
}

export function ungroup(id: string) {
  const d = need();
  S().commit({ ...d, groups: d.groups?.filter((g) => g.id !== id),
    layers: d.layers.map((l) => l.groupId === id ? { ...l, groupId: undefined } : l) }, 'Ungroup layers');
}

/** Deletes a group. With contents, its layers go too; without, they move up a level. */
export function deleteGroup(id: string, withContents: boolean) {
  const d = need(), group = d.groups?.find((g) => g.id === id);
  if (!group) return;
  if (!withContents) { ungroup(id); return; }
  const layers = d.layers.filter((l) => l.groupId !== id);
  if (!layers.length) { toast('A document needs at least one layer. Ungroup instead, or add a layer first.'); return; }
  const at = d.layers.findIndex((l) => l.groupId === id);
  const activeGone = !layers.some((l) => l.id === d.activeId);
  const activeId = activeGone ? layers[Math.max(0, Math.min(layers.length - 1, at - 1))].id : d.activeId;
  S().commit({ ...d, layers, groups: d.groups!.filter((g) => g.id !== id), activeId }, 'Delete group');
}

export function duplicateGroup(id: string) {
  const d = need(), group = d.groups?.find((g) => g.id === id);
  if (!group) return;
  const copy: LayerGroup = { ...group, id: uid(), name: `${group.name} copy` };
  const members = d.layers.filter((l) => l.groupId === id).map((l) => {
    const c = { ...l, id: uid(), groupId: copy.id } as Layer;
    if (isRaster(c)) (c as RasterLayer).canvas = cloneCanvas((l as RasterLayer).canvas);
    if (c.mask) c.mask = { ...c.mask, canvas: cloneCanvas(c.mask.canvas) };
    return c;
  });
  const last = d.layers.findLastIndex((l) => l.groupId === id);
  const layers = [...d.layers];
  layers.splice(last + 1, 0, ...members);
  S().commit({ ...d, layers, groups: [...(d.groups ?? []), copy], activeId: members.at(-1)?.id ?? d.activeId }, 'Duplicate group');
}

/** Flattens the visible layers of a group into one pixel layer in its place. */
export function mergeGroup(id: string) {
  const d = need(), group = d.groups?.find((g) => g.id === id);
  const members = d.layers.filter((l) => l.groupId === id);
  if (!group || !members.length) return;
  const merged = pixelLayer(group.name, flatten({ ...d, layers: members.map((l) => ({ ...l, groupId: undefined })), groups: [], selection: null }));
  const at = d.layers.findIndex((l) => l.groupId === id);
  const layers = d.layers.filter((l) => l.groupId !== id);
  layers.splice(at, 0, { ...merged, visible: group.visible });
  S().commit({ ...d, layers, groups: d.groups!.filter((g) => g.id !== id), activeId: merged.id }, 'Merge group');
}

/** Selects every layer of a group by making its top layer active. */
export function selectGroup(id: string) {
  const d = need(), top = d.layers.findLast((l) => l.groupId === id);
  if (top) setActive(top.id);
}

export function arrange(where: 'front' | 'forward' | 'backward' | 'back') {
  const d = need(), at = d.layers.findIndex((l) => l.id === d.activeId);
  if (at < 0) return;
  const to = where === 'front' ? d.layers.length - 1 : where === 'back' ? 0 : where === 'forward' ? at + 1 : at - 1;
  moveLayer(d.activeId!, to);
}

export function addAdjustment(kind: AdjustKind) {
  const d = need();
  let l = adjustLayer(labelOf(kind), defaultAdjustment(kind));
  if (d.selection) l = { ...l, mask: { canvas: maskCanvas(d.selection.data, d.width, d.height), x: 0, y: 0, enabled: true } };
  S().commit(insertAbove({ ...d, selection: null }, l), `New ${labelOf(kind)} layer`);
  return l.id;
}

export function fillLayer(color: string) {
  const d = need();
  const l = pixelLayer(uniqueName(d, 'Color fill'), filledCanvas(d.width, d.height, color));
  if (d.selection) l.mask = { canvas: maskCanvas(d.selection.data, d.width, d.height), x: 0, y: 0, enabled: true };
  S().commit(insertAbove(d, l), 'Color fill layer');
}

export function toggleClip() {
  const d = need(), l = activeLayer(d);
  if (!l) return;
  const at = d.layers.indexOf(l);
  if (at === 0 && !l.clip) { toast('A clipping mask needs a layer below it.'); return; }
  updateLayer(l.id, { clip: !l.clip }, l.clip ? 'Release clipping mask' : 'Create clipping mask');
}

export function rasterizeLayer() {
  const d = need(), l = activeLayer(d);
  if (!l || !isRaster(l) || (l.kind === 'pixel' && !l.smart)) return;
  S().commit(replaceLayer(d, l.id, rasterize(l)), isSmart(l) ? 'Rasterize smart object' : 'Rasterize layer');
}

// ---------------------------------------------------------------------------
// smart objects

export function convertToSmartObject(id = need().activeId) {
  const d = need(), l = d.layers.find((x) => x.id === id);
  if (!l || !isRaster(l)) { toast('Choose a pixel, text or shape layer to convert.'); return; }
  if (isSmart(l)) { toast(`${l.name} is already a smart object.`); return; }
  S().commit(replaceLayer(d, l.id, makeSmart(rasterize(l))), 'Convert to smart object');
}

export function updateSmartFilter(layerId: string, filterId: string, patch: { visible?: boolean; remove?: boolean }) {
  const d = need(), l = d.layers.find((x) => x.id === layerId);
  if (!isSmart(l)) return;
  const filters = patch.remove ? l.smart.filters.filter((f) => f.id !== filterId) : l.smart.filters.map((f) => (f.id === filterId ? { ...f, ...patch } : f));
  S().commit(replaceLayer(d, l.id, withSmart(l, { ...l.smart, filters })), patch.remove ? 'Delete smart filter' : 'Toggle smart filter');
}

/** Swaps the original pixels of a smart object, keeping its placement and filters. */
export function replaceSmartContents(source: HTMLCanvasElement) {
  const d = need(), l = activeLayer(d);
  if (!isSmart(l)) { toast('Select a smart object first.'); return; }
  // fit the new picture into the old one's footprint
  const old = l.smart.source, k = Math.min(old.width / source.width, old.height / source.height);
  const fitted = makeCanvas(Math.max(1, Math.round(source.width * k)), Math.max(1, Math.round(source.height * k)));
  const g = ctx2d(fitted); g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, fitted.width, fitted.height);
  const shift = new DOMMatrix([1, 0, 0, 1, (old.width - fitted.width) / 2, (old.height - fitted.height) / 2]);
  const m = new DOMMatrix(l.smart.m).multiply(shift);
  S().commit(replaceLayer(d, l.id, withSmart(l, { ...l.smart, source: fitted, m: [m.a, m.b, m.c, m.d, m.e, m.f] })), 'Replace contents');
}

/** Undoes every transform on a smart object, back to its original size and spot. */
export function resetSmartTransform() {
  const d = need(), l = activeLayer(d);
  if (!isSmart(l)) return;
  const m = l.smart.m;
  S().commit(replaceLayer(d, l.id, withSmart(l, { ...l.smart, m: [1, 0, 0, 1, Math.round(m[4]), Math.round(m[5])] })), 'Reset transform');
}

/** Renders a set of layers to one pixel layer. */
function mergeLayers(d: Doc, ids: string[], name: string): PixelLayer {
  const sub: Doc = { ...d, layers: d.layers.filter((l) => ids.includes(l.id)).map((l, i) => (i === 0 && l.clip ? { ...l, clip: false } : l)) };
  return pixelLayer(name, flatten(sub));
}

export function mergeDown() {
  const d = need(), at = d.layers.findIndex((l) => l.id === d.activeId);
  if (at <= 0) { toast('There is no layer below to merge into.'); return; }
  const below = d.layers[at - 1], top = d.layers[at];
  const merged = { ...mergeLayers(d, [below.id, top.id], below.name), blend: 'normal' as const };
  const layers = [...d.layers];
  layers.splice(at - 1, 2, merged);
  S().commit({ ...d, layers, activeId: merged.id }, 'Merge down');
}

export function mergeVisible() {
  const d = need();
  const visible = d.layers.filter((l) => l.visible);
  if (visible.length < 2) return;
  const merged = mergeLayers(d, visible.map((l) => l.id), 'Merged');
  const first = d.layers.findIndex((l) => l.visible);
  const layers = d.layers.filter((l) => !l.visible);
  layers.splice(Math.min(first, layers.length), 0, merged);
  S().commit({ ...d, layers, activeId: merged.id }, 'Merge visible');
}

export function flattenImage() {
  const d = need();
  const l = pixelLayer('Background', flatten(d, { background: '#ffffff' }));
  S().commit({ ...d, layers: [l], activeId: l.id }, 'Flatten image');
}

/** Ctrl Alt Shift E: stamps everything visible into a new layer on top. */
export function stampVisible() {
  const d = need();
  const l = pixelLayer('Stamp visible', flatten(d));
  S().commit({ ...d, layers: [...d.layers, l], activeId: l.id }, 'Stamp visible');
}

// masks
export function addMask(kind: 'reveal' | 'hide' | 'selection' | 'hideSelection') {
  const d = need(), l = activeLayer(d);
  if (!l) return;
  let mask = revealAllMask(d);
  if (kind === 'hide') mask = { ...mask, canvas: makeCanvas(d.width, d.height) };
  if (kind === 'selection' || kind === 'hideSelection') {
    if (!d.selection) { toast('Make a selection first.'); return; }
    const sel = kind === 'selection' ? d.selection : invert(d.selection, d.width, d.height);
    mask = { ...mask, canvas: sel ? maskCanvas(sel.data, d.width, d.height) : makeCanvas(d.width, d.height) };
  }
  S().commit({ ...replaceLayer(d, l.id, { mask }), selection: kind.includes('election') ? null : d.selection }, 'Add layer mask');
}

export function deleteMask(apply: boolean) {
  const d = need(), l = activeLayer(d);
  if (!l?.mask) return;
  if (apply && isRaster(l)) {
    const c = cloneCanvas(l.canvas), g = ctx2d(c);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(l.mask.canvas, l.mask.x - l.x, l.mask.y - l.y);
    S().commit(replaceLayer(d, l.id, { ...rasterize(l), canvas: c, mask: null } as Partial<Layer>), 'Apply layer mask');
    S().setMaskEdit(false);
    return;
  }
  S().commit(replaceLayer(d, l.id, { mask: null }), 'Delete layer mask');
  S().setMaskEdit(false);
}

export function invertMask() {
  const d = need(), l = activeLayer(d);
  if (!l?.mask) return;
  const { width: w, height: h } = l.mask.canvas;
  const px = pixelsOf(l.mask.canvas);
  for (let i = 3; i < px.data.length; i += 4) px.data[i] = 255 - px.data[i];
  S().commit(replaceLayer(d, l.id, { mask: { ...l.mask, canvas: canvasFromPixels(px.data, w, h) } }), 'Invert mask');
}

/** Loads a layer's opaque pixels as the selection (Ctrl-click a thumbnail). */
export function selectLayerPixels(id: string) {
  const d = need(), l = d.layers.find((x) => x.id === id);
  if (!l || !isRaster(l)) return;
  const c = makeCanvas(d.width, d.height), g = ctx2d(c);
  g.drawImage(l.canvas, l.x, l.y);
  const px = g.getImageData(0, 0, d.width, d.height).data;
  const sel: Selection = { data: new Uint8Array(d.width * d.height), width: d.width, height: d.height };
  for (let i = 0; i < sel.data.length; i++) sel.data[i] = px[i * 4 + 3];
  S().commit({ ...d, selection: sel }, 'Select layer pixels');
}

/** Loads one channel of the composite as a selection, like Ctrl-clicking a channel thumbnail. */
export function loadChannel(channel: 'rgb' | 'r' | 'g' | 'b' | 'a', mode: SelectMode = 'new') {
  const d = need();
  const px = ctx2d(flatten({ ...d, selection: null })).getImageData(0, 0, d.width, d.height).data;
  const sel: Selection = { data: new Uint8Array(d.width * d.height), width: d.width, height: d.height };
  const k = { r: 0, g: 1, b: 2, a: 3 } as const;
  for (let i = 0; i < sel.data.length; i++) {
    const o = i * 4;
    sel.data[i] = channel === 'rgb' ? Math.round(px[o] * 0.299 + px[o + 1] * 0.587 + px[o + 2] * 0.114) : px[o + k[channel]];
  }
  const names = { rgb: 'Load luminosity', r: 'Load red channel', g: 'Load green channel', b: 'Load blue channel', a: 'Load transparency' };
  setSelection(sel, names[channel], mode);
}

// ---------------------------------------------------------------------------
// selection

export function setSelection(sel: Selection | null, label: string, mode: SelectMode = 'new') {
  const d = need();
  S().commit({ ...d, selection: mode === 'new' ? sel : sel ? combine(d.selection, sel, mode) : d.selection }, label);
}
export const selectAll = () => { const d = need(); setSelection(allSel(d.width, d.height), 'Select all'); };
export const deselect = () => { if (need().selection) setSelection(null, 'Deselect'); };
export function reselect() { const s = S().savedSelection, d = need(); if (s && s.width === d.width && s.height === d.height) setSelection(s, 'Reselect'); }
export const inverse = () => { const d = need(); setSelection(invert(d.selection, d.width, d.height), 'Inverse'); };

export function modifySelection(kind: 'expand' | 'contract' | 'feather' | 'border' | 'smooth', amount: number) {
  const d = need();
  if (!d.selection) { toast('Make a selection first.'); return; }
  const s = d.selection;
  const next = kind === 'expand' ? expand(s, amount) : kind === 'contract' ? expand(s, -amount) : kind === 'feather' ? feather(s, amount) : kind === 'border' ? border(s, amount) : smooth(s, amount);
  setSelection(next, `${kind[0].toUpperCase()}${kind.slice(1)} selection`);
}

export function docImg(d: Doc, sampleAll = true): Img {
  if (sampleAll) {
    const c = flatten(d);
    return { data: ctx2d(c).getImageData(0, 0, c.width, c.height).data, width: c.width, height: c.height };
  }
  const l = activeLayer(d);
  const c = makeCanvas(d.width, d.height);
  if (l && isRaster(l)) ctx2d(c).drawImage(l.canvas, l.x, l.y);
  return { data: ctx2d(c).getImageData(0, 0, d.width, d.height).data, width: d.width, height: d.height };
}

export const toSel = (m: SoftMask, d: Doc) => fromFloat(m.data, d.width, d.height);

/**
 * Pixels for subject detection: the active layer alone when it is a placed image
 * (so its own border defines the background), otherwise the whole composite.
 */
export function subjectImg(d: Doc): Img {
  const l = activeLayer(d);
  if (l && isRaster(l) && l.visible) {
    const c = makeCanvas(d.width, d.height), g = ctx2d(c);
    g.drawImage(l.canvas, l.x, l.y);
    const px = g.getImageData(0, 0, d.width, d.height).data;
    let opaque = 0;
    for (let i = 3; i < px.length; i += 16) if (px[i] > 127) opaque++;
    if (opaque > (d.width * d.height) / 4 * 0.02) return { data: px, width: d.width, height: d.height };
  }
  return docImg(d);
}

/**
 * Subject mask from the on-device cutout model when the person allows it, otherwise
 * from the classical detector. `rect` limits the search to a box (Object selection).
 */
export async function findSubject(img: Img, useModel: boolean, rect?: { x: number; y: number; w: number; h: number }): Promise<SoftMask> {
  if (useModel) {
    try {
      const progress = (stage: string, p: number) => S().setBusy(stage === 'download' ? `Downloading the cutout model, ${Math.round(p)}% (once only)` : 'Finding the subject…');
      if (!rect) return await segmentForeground(img, progress);
      // run on the box alone so the model sees the object large, then place it back
      const x0 = Math.max(0, Math.floor(rect.x)), y0 = Math.max(0, Math.floor(rect.y));
      const w = Math.min(img.width - x0, Math.ceil(rect.w)), h = Math.min(img.height - y0, Math.ceil(rect.h));
      if (w > 4 && h > 4) {
        const crop = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) crop.set(img.data.subarray(((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4), y * w * 4);
        const part = await segmentForeground({ data: crop, width: w, height: h }, progress);
        const full = new Float32Array(img.width * img.height);
        for (let y = 0; y < h; y++) full.set(part.data.subarray(y * w, y * w + w), (y0 + y) * img.width + x0);
        return { data: full, width: img.width, height: img.height };
      }
    } catch (e) {
      toast(`The cutout model could not run here (${e instanceof Error ? e.message : String(e)}). Used the standard detector instead.`);
    }
  }
  return selectSubject(img, { quality: quality(), hint: rect });
}

/** Object selection: finds the subject inside a rectangle. */
export async function objectSelect(rect: { x: number; y: number; w: number; h: number }, mode: SelectMode) {
  const d = need();
  const useModel = await modelAllowed();
  await busy('Finding the object…', async () => {
    const m = await findSubject(subjectImg(d), useModel, rect);
    const sel = toSel(m, d);
    if (!selBounds(sel)) { toast('Nothing distinct was found in that box. Try a tighter box.'); return; }
    setSelection(sel, 'Object selection', mode);
  });
}

/**
 * Object selection, lasso mode: circle a subject loosely and the AI selects the object inside
 * the loop, with clean edges, instead of the rough loop itself.
 */
export async function objectSelectLasso(pts: { x: number; y: number }[], mode: SelectMode) {
  const d = need();
  if (pts.length < 3) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  if (x1 - x0 < 6 || y1 - y0 < 6) return;
  const grow = Math.max(6, Math.hypot(x1 - x0, y1 - y0) * 0.04);
  const pad = grow * 2;
  const rect = { x: Math.max(0, x0 - pad), y: Math.max(0, y0 - pad), w: 0, h: 0 };
  rect.w = Math.min(d.width, x1 + pad) - rect.x; rect.h = Math.min(d.height, y1 + pad) - rect.y;
  const useModel = await modelAllowed();
  await busy('Finding the object…', async () => {
    const m = await findSubject(subjectImg(d), useModel, rect);
    // keep only what the loop encloses; the loop is grown a little so a tight loop does not clip the edges
    const loop = makeCanvas(d.width, d.height), g = ctx2d(loop);
    g.fillStyle = g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.lineWidth = grow * 2;
    g.beginPath(); g.moveTo(pts[0].x, pts[0].y); for (const p of pts.slice(1)) g.lineTo(p.x, p.y); g.closePath(); g.fill(); g.stroke();
    const a = g.getImageData(0, 0, d.width, d.height).data;
    const data = new Float32Array(m.data.length);
    for (let i = 0; i < data.length; i++) data[i] = m.data[i] * (a[i * 4 + 3] / 255);
    const sel = toSel({ data, width: m.width, height: m.height }, d);
    if (!selBounds(sel)) { toast('Nothing distinct was found inside the loop. Try circling the object a little more loosely.'); return; }
    setSelection(sel, 'Object selection', mode);
  });
}

export async function smartSelect(kind: 'subject' | 'sky' | 'focus' | 'skin', mode: SelectMode = 'new') {
  const d = need();
  const labels = { subject: 'Select subject', sky: 'Select sky', focus: 'Focus area', skin: 'Select skin' } as const;
  const useModel = kind === 'subject' && await modelAllowed();
  await busy(`${labels[kind]}…`, async () => {
    const img = kind === 'subject' ? subjectImg(d) : docImg(d);
    const m = kind === 'subject' ? await findSubject(img, useModel) : kind === 'sky' ? selectSky(img) : kind === 'focus' ? selectFocus(img) : selectSkin(img);
    const sel = toSel(m, d);
    if (!selBounds(sel)) { toast(kind === 'sky' ? 'No sky found in this photo.' : 'Nothing distinct enough was found.'); return; }
    setSelection(sel, labels[kind], mode);
  });
}

export function colorRangeSelection(sample: [number, number, number], fuzziness: number): Selection {
  const d = need();
  return toSel(colorRange(docImg(d), sample, fuzziness), d);
}

// ---------------------------------------------------------------------------
// edit

let clipboard: { canvas: HTMLCanvasElement; x: number; y: number } | null = null;

function selectedPixels(d: Doc, merged: boolean): { canvas: HTMLCanvasElement; x: number; y: number } | null {
  const src = merged ? flatten(d) : (() => { const l = activeLayer(d); if (!l || !isRaster(l)) return null; const c = makeCanvas(d.width, d.height); ctx2d(c).drawImage(l.canvas, l.x, l.y); return c; })();
  if (!src) return null;
  const sel = d.selection;
  const b = sel ? selBounds(sel) : { x: 0, y: 0, w: d.width, h: d.height };
  if (!b) return null;
  const c = makeCanvas(b.w, b.h), g = ctx2d(c);
  g.drawImage(src, -b.x, -b.y);
  if (sel) { g.globalCompositeOperation = 'destination-in'; g.drawImage(selCanvas(sel), -b.x, -b.y); }
  return { canvas: c, x: b.x, y: b.y };
}

export async function copy(merged = false) {
  const d = need();
  clipboard = selectedPixels(d, merged);
  if (!clipboard) return;
  try {
    const blob = await new Promise<Blob | null>((r) => clipboard!.canvas.toBlob(r, 'image/png'));
    if (blob && navigator.clipboard && 'write' in navigator.clipboard) await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  } catch { /* the in-app clipboard still works */ }
  toast(merged ? 'Copied merged' : 'Copied');
}

export function cut() {
  const d = need();
  clipboard = selectedPixels(d, false);
  clearSelected('Cut');
}

export function clearSelected(label = 'Clear') {
  const d = need();
  const l = editable(d, 'clear');
  if (!l) return;
  const c = cloneCanvas(l.canvas), g = ctx2d(c);
  if (d.selection) { g.globalCompositeOperation = 'destination-out'; g.drawImage(selCanvas(d.selection), -l.x, -l.y); }
  else g.clearRect(0, 0, c.width, c.height);
  S().commit(replaceLayer(d, l.id, { ...l, canvas: c }), label);
}

export function pasteCanvas(canvas: HTMLCanvasElement, name = 'Pasted', at?: { x: number; y: number }) {
  const d = need();
  const x = at?.x ?? Math.round((d.width - canvas.width) / 2), y = at?.y ?? Math.round((d.height - canvas.height) / 2);
  S().commit(insertAbove({ ...d, selection: null }, pixelLayer(name, canvas, x, y)), 'Paste');
}

export async function paste(inPlace = false) {
  try {
    if (navigator.clipboard && 'read' in navigator.clipboard) {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (!type) continue;
        const blob = await item.getType(type);
        if (clipboard && blob.size && await sameAsClipboard(blob)) break;
        const bmp = await createImageBitmap(blob);
        const c = makeCanvas(bmp.width, bmp.height); ctx2d(c).drawImage(bmp, 0, 0); bmp.close();
        pasteCanvas(c);
        return;
      }
    }
  } catch { /* fall back to the in-app clipboard */ }
  if (!clipboard) { toast('Nothing to paste.'); return; }
  pasteCanvas(cloneCanvas(clipboard.canvas), 'Pasted', inPlace ? { x: clipboard.x, y: clipboard.y } : undefined);
}
async function sameAsClipboard(blob: Blob) {
  const bmp = await createImageBitmap(blob);
  const same = !!clipboard && bmp.width === clipboard.canvas.width && bmp.height === clipboard.canvas.height;
  bmp.close();
  return same;
}

export type FillWith = 'foreground' | 'background' | 'white' | 'black' | 'gray' | 'content-aware';
export async function fill(what: FillWith, opacity = 100) {
  const d = need();
  if (what === 'content-aware') { await contentAwareSelection(); return; }
  const l = editable(d, 'fill');
  if (!l) return;
  const color = what === 'foreground' ? S().fg : what === 'background' ? S().bg : what === 'white' ? '#ffffff' : what === 'black' ? '#000000' : '#808080';
  const layer = makeCanvas(l.canvas.width, l.canvas.height), lg = ctx2d(layer);
  lg.fillStyle = color; lg.fillRect(0, 0, layer.width, layer.height);
  if (d.selection) { lg.globalCompositeOperation = 'destination-in'; lg.drawImage(selCanvas(d.selection), -l.x, -l.y); }
  const c = cloneCanvas(l.canvas), g = ctx2d(c);
  g.globalAlpha = opacity / 100; g.drawImage(layer, 0, 0);
  S().commit(replaceLayer(d, l.id, { ...l, canvas: c }), 'Fill');
}

export function strokeSelection(width: number, color: string, position: 'inside' | 'center' | 'outside') {
  const d = need();
  if (!d.selection) { toast('Make a selection first.'); return; }
  const l = editable(d, 'stroke');
  if (!l) return;
  const s = d.selection;
  const outer = position === 'inside' ? s : expand(s, position === 'center' ? width / 2 : width);
  const inner = position === 'outside' ? s : expand(s, position === 'center' ? -width / 2 : -width);
  const ring = new Uint8Array(s.data.length);
  for (let i = 0; i < ring.length; i++) ring[i] = Math.max(0, outer.data[i] - inner.data[i]);
  const paint = makeCanvas(d.width, d.height), pg = ctx2d(paint);
  pg.fillStyle = color; pg.fillRect(0, 0, d.width, d.height);
  pg.globalCompositeOperation = 'destination-in'; pg.drawImage(maskCanvas(ring, d.width, d.height), 0, 0);
  const c = cloneCanvas(l.canvas); ctx2d(c).drawImage(paint, -l.x, -l.y);
  S().commit(replaceLayer(d, l.id, { ...l, canvas: c }), 'Stroke');
}

/** Fills the selection (or a hole mask) from surrounding texture. */
export async function contentAwareSelection(hole?: Uint8Array, label = 'Content-aware fill') {
  const d = need();
  const holeMask = hole ?? (d.selection ? (() => { const s = expand(d.selection!, 2); const h = new Uint8Array(s.data.length); for (let i = 0; i < h.length; i++) h[i] = s.data[i] > 24 ? 1 : 0; return h; })() : null);
  if (!holeMask) { toast('Select the area to remove first.'); return; }
  const l = editable(d, 'fill');
  if (!l) return;
  await busy('Filling from surrounding texture…', () => {
    const img = docImg(d, S().opts.sampleAll);
    const out = contentAwareFill(img, holeMask);
    const patch = canvasFromPixels(out, d.width, d.height);
    const holeC = makeCanvas(d.width, d.height);
    const hp = new Uint8ClampedArray(d.width * d.height * 4);
    for (let i = 0; i < holeMask.length; i++) if (holeMask[i]) { hp[i * 4] = hp[i * 4 + 1] = hp[i * 4 + 2] = hp[i * 4 + 3] = 255; }
    ctx2d(holeC).putImageData(new ImageData(hp, d.width, d.height), 0, 0);
    const pg = ctx2d(patch);
    pg.globalCompositeOperation = 'destination-in'; pg.drawImage(holeC, 0, 0);
    const c = cloneCanvas(l.canvas), g = ctx2d(c);
    g.drawImage(patch, -l.x, -l.y);
    S().commit({ ...replaceLayer(d, l.id, { ...l, canvas: c }), selection: hole ? d.selection : null }, label);
  });
}

// ---------------------------------------------------------------------------
// transform and canvas

function transformLayerCanvas(l: RasterLayer, fn: (g: CanvasRenderingContext2D, w: number, h: number) => void, swap = false): RasterLayer {
  const { width: w, height: h } = l.canvas;
  const c = makeCanvas(swap ? h : w, swap ? w : h);
  const g = ctx2d(c);
  fn(g, w, h);
  g.drawImage(l.canvas, 0, 0);
  return { ...rasterize(l), canvas: c };
}

const aroundCentre = (l: RasterLayer, op: DOMMatrix) => {
  const cx = l.x + l.canvas.width / 2, cy = l.y + l.canvas.height / 2;
  return new DOMMatrix().translate(cx, cy).multiply(op).translate(-cx, -cy);
};

export function flipLayer(axis: 'h' | 'v') {
  const d = need(), l = activeRaster(d, 'flip');
  if (!l) return;
  if (isSmart(l)) { applyTransform(l.id, aroundCentre(l, new DOMMatrix().scale(axis === 'h' ? -1 : 1, axis === 'v' ? -1 : 1))); return; }
  const next = transformLayerCanvas(l, (g, w, h) => { if (axis === 'h') { g.translate(w, 0); g.scale(-1, 1); } else { g.translate(0, h); g.scale(1, -1); } });
  S().commit(replaceLayer(d, l.id, next), axis === 'h' ? 'Flip horizontal' : 'Flip vertical');
}

export function rotateLayer(deg: 90 | -90 | 180) {
  const d = need(), l = activeRaster(d, 'rotate');
  if (!l) return;
  if (isSmart(l)) { applyTransform(l.id, aroundCentre(l, new DOMMatrix().rotate(deg))); return; }
  const swap = deg !== 180;
  const next = transformLayerCanvas(l, (g, w, h) => {
    if (deg === 90) { g.translate(h, 0); g.rotate(Math.PI / 2); }
    else if (deg === -90) { g.translate(0, w); g.rotate(-Math.PI / 2); }
    else { g.translate(w, h); g.rotate(Math.PI); }
  }, swap);
  const cx = l.x + l.canvas.width / 2, cy = l.y + l.canvas.height / 2;
  S().commit(replaceLayer(d, l.id, { ...next, x: Math.round(cx - next.canvas.width / 2), y: Math.round(cy - next.canvas.height / 2) } as Partial<Layer>), `Rotate ${deg}°`);
}

/** Bakes a document-space matrix into a raster layer (and its mask). */
export function applyTransform(id: string, m: DOMMatrix) {
  const d = need(), l = d.layers.find((x) => x.id === id);
  if (!l || !isRaster(l)) return;
  const bake = (src: HTMLCanvasElement, x: number, y: number) => {
    const pts = [[x, y], [x + src.width, y], [x, y + src.height], [x + src.width, y + src.height]].map(([px, py]) => new DOMPoint(px, py).matrixTransform(m));
    const x0 = Math.floor(Math.min(...pts.map((p) => p.x))), y0 = Math.floor(Math.min(...pts.map((p) => p.y)));
    const x1 = Math.ceil(Math.max(...pts.map((p) => p.x))), y1 = Math.ceil(Math.max(...pts.map((p) => p.y)));
    const c = makeCanvas(Math.max(1, x1 - x0), Math.max(1, y1 - y0)), g = ctx2d(c);
    g.imageSmoothingQuality = 'high';
    g.setTransform(new DOMMatrix([1, 0, 0, 1, -x0, -y0]).multiply(m));
    g.drawImage(src, x, y);
    return { canvas: c, x: x0, y: y0 };
  };
  const mask = l.mask ? { ...l.mask, ...bake(l.mask.canvas, l.mask.x, l.mask.y) } : null;
  // smart objects re-render from the original, so repeated transforms never soften them
  if (isSmart(l)) { S().commit(replaceLayer(d, id, { ...transformSmart(l, m), mask } as Partial<Layer>), 'Free transform'); return; }
  const body = bake(l.canvas, l.x, l.y);
  S().commit(replaceLayer(d, id, { ...rasterize(l), ...body, mask } as Partial<Layer>), 'Free transform');
}

function shiftLayers(d: Doc, dx: number, dy: number): Layer[] {
  return d.layers.map((l) => ({
    ...l, ...(isRaster(l) ? { x: l.x + dx, y: l.y + dy } : {}),
    ...(isSmart(l) ? { smart: { ...l.smart, m: [l.smart.m[0], l.smart.m[1], l.smart.m[2], l.smart.m[3], l.smart.m[4] + dx, l.smart.m[5] + dy] } } : {}),
    mask: l.mask ? { ...l.mask, x: l.mask.x + dx, y: l.mask.y + dy } : null,
  }) as Layer);
}

export function cropTo(r: { x: number; y: number; w: number; h: number }) {
  const d = need();
  const x = Math.round(r.x), y = Math.round(r.y), w = Math.max(1, Math.round(r.w)), h = Math.max(1, Math.round(r.h));
  S().commit({ ...d, width: w, height: h, layers: shiftLayers(d, -x, -y), selection: null }, 'Crop');
}

export function cropToSelection() {
  const d = need(), b = d.selection && selBounds(d.selection);
  if (!b) { toast('Make a selection first.'); return; }
  cropTo(b);
}

export function trim() {
  const d = need();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of d.layers) {
    if (!isRaster(l) || !l.visible) continue;
    const b = contentBounds(l);
    if (!b) continue;
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  }
  if (!Number.isFinite(x0)) return;
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(d.width, x1); y1 = Math.min(d.height, y1);
  if (x1 - x0 === d.width && y1 - y0 === d.height) { toast('Nothing to trim.'); return; }
  cropTo({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
}

export function canvasSize(w: number, h: number, anchor: [number, number]) {
  const d = need();
  const dx = Math.round((w - d.width) * anchor[0]), dy = Math.round((h - d.height) * anchor[1]);
  S().commit({ ...d, width: w, height: h, layers: shiftLayers(d, dx, dy), selection: null }, 'Canvas size');
}

export function imageSize(w: number, h: number) {
  const d = need();
  const kx = w / d.width, ky = h / d.height;
  const scale = (c: HTMLCanvasElement) => {
    const out = makeCanvas(Math.max(1, Math.round(c.width * kx)), Math.max(1, Math.round(c.height * ky))), g = ctx2d(out);
    g.imageSmoothingQuality = 'high';
    g.drawImage(c, 0, 0, out.width, out.height);
    return out;
  };
  const layers = d.layers.map((l) => ({
    ...(isSmart(l) ? transformSmart(l, new DOMMatrix().scale(kx, ky)) : isRaster(l) ? { ...rasterize(l), canvas: scale(l.canvas), x: Math.round(l.x * kx), y: Math.round(l.y * ky) } : l),
    mask: l.mask ? { ...l.mask, canvas: scale(l.mask.canvas), x: Math.round(l.mask.x * kx), y: Math.round(l.mask.y * ky) } : null,
  }) as Layer);
  S().commit({ ...d, width: w, height: h, layers, selection: null }, 'Image size');
}

export function rotateCanvas(deg: 90 | -90 | 180, flip?: 'h' | 'v') {
  const d = need();
  const swap = !flip && deg !== 180;
  const W = swap ? d.height : d.width, H = swap ? d.width : d.height;
  const map = (c: HTMLCanvasElement, x: number, y: number) => {
    const out = makeCanvas(W, H), g = ctx2d(out);
    if (flip === 'h') { g.translate(W, 0); g.scale(-1, 1); }
    else if (flip === 'v') { g.translate(0, H); g.scale(1, -1); }
    else if (deg === 90) { g.translate(W, 0); g.rotate(Math.PI / 2); }
    else if (deg === -90) { g.translate(0, H); g.rotate(-Math.PI / 2); }
    else { g.translate(W, H); g.rotate(Math.PI); }
    g.drawImage(c, x, y);
    return out;
  };
  const canvasM = flip === 'h' ? new DOMMatrix([-1, 0, 0, 1, W, 0]) : flip === 'v' ? new DOMMatrix([1, 0, 0, -1, 0, H])
    : deg === 90 ? new DOMMatrix([0, 1, -1, 0, W, 0]) : deg === -90 ? new DOMMatrix([0, -1, 1, 0, 0, H]) : new DOMMatrix([-1, 0, 0, -1, W, H]);
  const layers = d.layers.map((l) => ({
    ...(isSmart(l) ? transformSmart(l, canvasM) : isRaster(l) ? { ...rasterize(l), canvas: map(l.canvas, l.x, l.y), x: 0, y: 0 } : l),
    mask: l.mask ? { ...l.mask, canvas: map(l.mask.canvas, l.mask.x, l.mask.y), x: 0, y: 0 } : null,
  }) as Layer);
  S().commit({ ...d, width: W, height: H, layers, selection: null }, flip ? `Flip canvas ${flip === 'h' ? 'horizontal' : 'vertical'}` : `Rotate canvas ${deg}°`);
}

// ---------------------------------------------------------------------------
// pixel edits: adjustments, filters, auto tone

/** Pixels of an editable layer plus a commit helper that respects the selection. */
export function pixelEdit(verb: string) {
  const d = need(), l = editable(d, verb);
  if (!l) return null;
  const px = pixelsOf(l.canvas);
  return {
    d, l, px,
    commit(data: Uint8ClampedArray, label: string) {
      const after = canvasFromPixels(data, l.canvas.width, l.canvas.height);
      S().commit(replaceLayer(d, l.id, { ...l, canvas: withSelection(l.canvas, after, l.x, l.y, d.selection) }), label);
    },
    preview(data: Uint8ClampedArray) {
      const after = canvasFromPixels(data, l.canvas.width, l.canvas.height);
      S().setOv({ content: { layerId: l.id, canvas: withSelection(l.canvas, after, l.x, l.y, d.selection), x: l.x, y: l.y } });
    },
  };
}

export function adjustPixels(a: Adjustment, previewOnly = false) {
  const e = pixelEdit('adjust');
  if (!e) return;
  const data = new Uint8ClampedArray(e.px.data);
  applyAdjustment(data, a);
  if (previewOnly) e.preview(data); else { S().setOv({}); e.commit(data, labelOf(a.kind)); }
}

export function filterPixels(id: FilterId, label: string, values: Record<string, number>, previewOnly = false) {
  const d0 = need(), sl = activeLayer(d0);
  if (isSmart(sl)) {
    // smart filter: stored on the object, editable and removable later
    const filters = [...sl.smart.filters, { id: uid(), filter: id, label, values, visible: true }];
    if (previewOnly) { const r = renderSmart({ ...sl.smart, filters }); S().setOv({ content: { layerId: sl.id, canvas: r.canvas, x: r.x, y: r.y } }); return; }
    S().setOv({});
    S().commit(replaceLayer(d0, sl.id, withSmart(sl, { ...sl.smart, filters })), `Smart filter: ${label}`);
    useCompose.setState({ lastFilter: { id, values } });
    return;
  }
  const e = pixelEdit('filter');
  if (!e) return;
  const out = runFilter(id, e.px.data, e.px.width, e.px.height, values, 7);
  if (previewOnly) e.preview(out);
  else { S().setOv({}); e.commit(out, label); useCompose.setState({ lastFilter: { id, values } }); }
}

export function autoTone(kind: 'tone' | 'contrast' | 'color') {
  const e = pixelEdit('adjust');
  if (!e) return;
  const img: Img = { data: e.px.data, width: e.px.width, height: e.px.height };
  const ranges = autoLevels(img, { perChannel: kind !== 'contrast', clip: kind === 'tone' ? 0.001 : 0.005 });
  const data = new Uint8ClampedArray(e.px.data);
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) {
    const [lo, hi] = ranges[c];
    data[i + c] = (data[i + c] - lo) * 255 / Math.max(1, hi - lo);
  }
  if (kind === 'color') {
    // neutralise the remaining midtone cast toward grey
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 16) { if (!data[i + 3]) continue; r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
    const m = (r + g + b) / 3 / Math.max(1, n);
    const k = [m / Math.max(1, r / n), m / Math.max(1, g / n), m / Math.max(1, b / n)].map((v) => 1 + (v - 1) * 0.6);
    for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = data[i + c] * k[c];
  }
  e.commit(data, kind === 'tone' ? 'Auto tone' : kind === 'contrast' ? 'Auto contrast' : 'Auto color');
}

// ---------------------------------------------------------------------------
// smart tools (classical vision, see lib/vision.ts)

export async function removeBackground() {
  const d = need(), l = activeRaster(d, 'cut out');
  if (!l) return;
  const useModel = await modelAllowed();
  await busy('Finding the subject…', async () => {
    const m = await findSubject(subjectImg(d), useModel);
    if (!selBounds(toSel(m, d))) { toast('No clear subject was found.'); return; }
    const mask = { canvas: maskCanvas(m.data, d.width, d.height, true), x: 0, y: 0, enabled: true };
    // clean the old background's colour out of the soft edges (hair stops glowing)
    const clean = l.kind === 'pixel' && !l.smart ? { canvas: decontaminate(l.canvas, l.x, l.y, mask) } : {};
    S().commit(replaceLayer(d, l.id, { ...clean, mask } as Partial<Layer>), 'AI remove background');
  });
}

/** Matches the active layer's colour to another layer, or to a reference image. */
export async function matchColor(from: { layerId?: string; canvas?: HTMLCanvasElement }, amount: number, luminance: number) {
  const e = pixelEdit('match');
  if (!e) return;
  await busy('Matching color…', () => {
    const src = from.canvas ?? (() => { const l = e.d.layers.find((x) => x.id === from.layerId); return l && isRaster(l) ? l.canvas : null; })();
    if (!src) { toast('Choose a source to match.'); return; }
    const ref = pixelsOf(src);
    const img: Img = { data: e.px.data, width: e.px.width, height: e.px.height };
    const out = transferColor(img, labStats(img), labStats({ data: ref.data, width: ref.width, height: ref.height }), { amount: amount / 100, luminance: luminance / 100 });
    e.commit(out, 'Match color');
  });
}

/** Harmonize: blends the active layer's colour toward whatever sits beneath it. */
export async function harmonize(amount: number) {
  const d = need(), l = activeRaster(d, 'harmonize');
  if (!l) return;
  const at = d.layers.indexOf(l);
  if (at <= 0) { toast('Harmonize needs a background layer below.'); return; }
  const below = flatten({ ...d, layers: d.layers.slice(0, at) });
  await matchColor({ canvas: below }, amount, amount * 0.6);
}

export async function skyReplace(sky: HTMLCanvasElement, opts: { shift: number; tone: number; edge: number }) {
  const d = need();
  await busy('Replacing the sky…', () => {
    const img = docImg(d);
    const m = selectSky(img);
    const sel = toSel(m, d);
    if (!selBounds(sel)) { toast('No sky found in this photo.'); return; }
    // fit the sky over the masked area, cover style
    const b = selBounds(sel)!;
    const skyLayerCanvas = makeCanvas(d.width, d.height), g = ctx2d(skyLayerCanvas);
    const targetH = b.y + b.h + d.height * 0.1;
    const k = Math.max(d.width / sky.width, targetH / sky.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(sky, (d.width - sky.width * k) / 2 + opts.shift * d.width / 100, 0, sky.width * k, sky.height * k);
    const soft = opts.edge > 0 ? feather(sel, opts.edge) : sel;
    let next = insertAbove({ ...d, activeId: d.layers[d.layers.length - 1].id }, { ...pixelLayer('Sky', skyLayerCanvas), mask: { canvas: maskCanvas(soft.data, d.width, d.height), x: 0, y: 0, enabled: true } });
    if (opts.tone > 0) {
      // tint the foreground toward the new sky so the light agrees
      const skyPx = ctx2d(skyLayerCanvas).getImageData(0, 0, d.width, d.height);
      const st = labStats({ data: skyPx.data, width: d.width, height: d.height });
      const fg = invert(sel, d.width, d.height);
      const adj: Adjustment = { kind: 'photoFilter', color: labToHex(st.mean), density: Math.round(opts.tone * 0.4), preserve: true };
      const tone = { ...adjustLayer('Sky lighting', adj), mask: fg ? { canvas: maskCanvas(feather(fg, 6).data, d.width, d.height), x: 0, y: 0, enabled: true } : null };
      next = insertAbove(next, tone);
    }
    S().commit({ ...next, selection: null }, 'Sky replacement');
  });
}
function labToHex(mean: [number, number, number]) {
  // brighten the sky's average colour into a usable filter colour
  const k = 70 / Math.max(1, mean[0]);
  const L = 70, a = mean[1] * k * 1.6, b = mean[2] * k * 1.6;
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const inv = (t: number) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883;
  const lin = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];
  const s = lin.map((c) => Math.round(255 * Math.max(0, Math.min(1, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))));
  return `#${s.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Depth blur: keeps the subject sharp and blurs the rest, more with distance from it. */
export async function depthBlur(amount: number, falloff: number, preview = false) {
  const e = pixelEdit('blur');
  if (!e) return;
  await busy('Estimating depth…', () => {
    const img: Img = { data: e.px.data, width: e.px.width, height: e.px.height };
    const subject = depthCache.get(e.l.canvas) ?? selectSubject(img);
    depthCache.set(e.l.canvas, subject);
    const n = img.width * img.height;
    const blurred = runFilter('gaussian', img.data, img.width, img.height, { radius: Math.max(1, amount / 3) });
    const heavy = runFilter('gaussian', img.data, img.width, img.height, { radius: Math.max(1, amount) });
    const out = new Uint8ClampedArray(img.data);
    for (let i = 0; i < n; i++) {
      const y = Math.floor(i / img.width) / img.height;
      // farther from the subject and higher in frame reads as farther away
      const back = 1 - subject.data[i];
      const far = Math.min(1, back * (0.6 + (1 - y) * falloff / 100));
      for (let c = 0; c < 3; c++) {
        const near = img.data[i * 4 + c] + (blurred[i * 4 + c] - img.data[i * 4 + c]) * Math.min(1, back * 2);
        out[i * 4 + c] = near + (heavy[i * 4 + c] - near) * far;
      }
    }
    if (preview) e.preview(out); else { S().setOv({}); e.commit(out, 'Depth blur'); }
  });
}
const depthCache = new WeakMap<HTMLCanvasElement, SoftMask>();

export async function skinSmoothing(smoothness: number, preview = false) {
  const e = pixelEdit('smooth');
  if (!e) return;
  await busy('Smoothing skin…', () => {
    const img: Img = { data: e.px.data, width: e.px.width, height: e.px.height };
    const skin = selectSkin(img);
    const radius = Math.max(2, Math.round(Math.max(img.width, img.height) / 300));
    const out = smoothPreservingEdges(img, radius, smoothness / 100, skin.data.map((v) => v * smoothness / 100));
    if (preview) e.preview(out); else { S().setOv({}); e.commit(out, 'Skin smoothing'); }
  });
}

/** Super zoom: doubles resolution with high-quality resampling and a detail pass. */
export async function superZoom(factor: 2 | 3 | 4) {
  const d = need();
  const w = d.width * factor, h = d.height * factor;
  if (w > 10000 || h > 10000 || w * h > 50_000_000) { toast('The result would be over the 50 megapixel limit.'); return; }
  await busy('Enlarging…', () => {
    imageSize(w, h);
    const e = pixelEdit('sharpen');
    if (!e) return;
    const out = runFilter('unsharp', e.px.data, e.px.width, e.px.height, { amount: 60, radius: factor * 0.8, threshold: 2 });
    e.commit(out, `Super zoom ${factor}×`);
  });
}

export async function denoise(strength: number) {
  const e = pixelEdit('denoise');
  if (!e) return;
  await busy('Reducing noise…', () => {
    const img: Img = { data: e.px.data, width: e.px.width, height: e.px.height };
    e.commit(smoothPreservingEdges(img, 2 + Math.round(strength / 30), strength / 140), 'Denoise');
  });
}

// ---------------------------------------------------------------------------
// more layer commands

/** Ctrl J / Shift Ctrl J: selected pixels to a new layer, optionally cutting them out. */
export function layerVia(cutOut: boolean) {
  const d = need();
  if (!d.selection) { if (!cutOut) duplicateLayer(); return; }
  const l = editable(d, cutOut ? 'cut' : 'copy');
  if (!l) return;
  const piece = makeCanvas(d.width, d.height), pg = ctx2d(piece);
  pg.drawImage(l.canvas, l.x, l.y);
  pg.globalCompositeOperation = 'destination-in';
  pg.drawImage(selCanvas(d.selection), 0, 0);
  let next = d;
  if (cutOut) {
    const c = cloneCanvas(l.canvas), g = ctx2d(c);
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(selCanvas(d.selection), -l.x, -l.y);
    next = replaceLayer(d, l.id, { ...l, canvas: c });
  }
  const layer = pixelLayer(cutOut ? 'Layer via cut' : 'Layer via copy', piece);
  S().commit({ ...insertAbove(next, layer, l.id), selection: null }, cutOut ? 'Layer via cut' : 'Layer via copy');
}

/** Delete key: clears the selection, or removes the layer when nothing is selected. */
export function deleteKey() {
  const d = need();
  if (d.selection) clearSelected();
  else deleteLayer();
}

export function magicErase(x: number, y: number) {
  const d = need();
  const l = editable(d, 'erase');
  if (!l) return;
  const o = S().opts;
  const c = makeCanvas(d.width, d.height), g = ctx2d(c);
  g.drawImage(l.canvas, l.x, l.y);
  const px = g.getImageData(0, 0, d.width, d.height).data;
  // local import to keep the selection helpers in one place
  const sel = wandSel(px, d.width, d.height, Math.floor(x), Math.floor(y), o.tolerance, o.contiguous);
  const out = cloneCanvas(l.canvas), og = ctx2d(out);
  og.globalCompositeOperation = 'destination-out';
  og.drawImage(selCanvas(sel), -l.x, -l.y);
  S().commit(replaceLayer(d, l.id, { ...l, canvas: out }), 'Magic eraser');
}

export function desaturate() { adjustPixels({ kind: 'hueSat', hue: 0, saturation: -100, lightness: 0, colorize: false }); }

export function equalize() {
  const e = pixelEdit('equalize');
  if (!e) return;
  const hist = new Float64Array(256);
  const data = new Uint8ClampedArray(e.px.data);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) { if (!data[i + 3]) continue; hist[Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])]++; n++; }
  const cdf = new Float64Array(256);
  let acc = 0;
  for (let i = 0; i < 256; i++) { acc += hist[i]; cdf[i] = acc / Math.max(1, n); }
  for (let i = 0; i < data.length; i += 4) {
    const y = Math.max(1, 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    const k = (cdf[Math.round(y)] * 255) / y;
    data[i] *= k; data[i + 1] *= k; data[i + 2] *= k;
  }
  e.commit(data, 'Equalize');
}

// paths
function pathCanvas(d: Doc, p: PenPath, paint: (g: CanvasRenderingContext2D) => void) {
  const c = makeCanvas(d.width, d.height), g = ctx2d(c);
  g.beginPath(); tracePath(g, p); paint(g);
  return c;
}
export function pathToSelection(p: PenPath, mode: SelectMode = 'new') {
  const d = need();
  if (p.pts.length < 3) { toast('A selection needs at least three points.'); return; }
  const sel = selFromPath(d.width, d.height, (g) => tracePath(g, { ...p, closed: true }));
  setSelection(feather(sel, S().opts.feather), 'Make selection', mode);
  // like Photoshop, the path is used up: only the marching ants stay on the canvas
  useComposeUI.getState().setPath(null);
}
export function fillPath(p: PenPath) {
  const d = need(), l = editable(d, 'fill');
  if (!l || p.pts.length < 3) return;
  const paint = pathCanvas(d, { ...p, closed: true }, (g) => { g.fillStyle = S().fg; g.fill(); });
  const c = cloneCanvas(l.canvas); ctx2d(c).drawImage(paint, -l.x, -l.y);
  S().commit(replaceLayer(d, l.id, { ...l, canvas: c }), 'Fill path');
}
export function strokePath(p: PenPath) {
  const d = need(), l = editable(d, 'stroke');
  if (!l || p.pts.length < 2) return;
  const o = S().opts;
  const paint = pathCanvas(d, p, (g) => { g.strokeStyle = S().fg; g.lineWidth = Math.max(1, o.size / 4); g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); });
  const c = cloneCanvas(l.canvas); ctx2d(c).drawImage(paint, -l.x, -l.y);
  S().commit(replaceLayer(d, l.id, { ...l, canvas: c }), 'Stroke path');
}
export function pathToShapeLayer(p: PenPath) {
  const d = need();
  if (p.pts.length < 2) return;
  const closed = p.closed || p.pts.length > 2;
  const paint = pathCanvas(d, { ...p, closed }, (g) => {
    if (closed) { g.fillStyle = S().fg; g.fill(); }
    else { g.strokeStyle = S().fg; g.lineWidth = S().opts.strokeWidth; g.stroke(); }
  });
  S().commit(insertAbove(d, pixelLayer(uniqueName(d, 'Path shape'), paint)), 'Shape from path');
  useComposeUI.getState().setPath(null);
}

/** Red-eye: pulls strong reds toward the pupil's darkness inside a circle. */
export function redEye(x: number, y: number, r: number) {
  const d = need(), l = editable(d, 'fix');
  if (!l) return;
  const c = cloneCanvas(l.canvas), g = ctx2d(c);
  const x0 = Math.max(0, Math.floor(x - r - l.x)), y0 = Math.max(0, Math.floor(y - r - l.y));
  const w = Math.min(c.width - x0, Math.ceil(r * 2)), h = Math.min(c.height - y0, Math.ceil(r * 2));
  if (w <= 0 || h <= 0) return;
  const img = g.getImageData(x0, y0, w, h);
  let changed = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const dx = x0 + i + l.x - x, dy = y0 + j + l.y - y;
    if (dx * dx + dy * dy > r * r) continue;
    const o = (j * w + i) * 4, R = img.data[o], G = img.data[o + 1], B = img.data[o + 2];
    if (R > 1.4 * Math.max(G, B) && R > 60) { img.data[o] = (G + B) / 2 * 0.8; img.data[o + 1] *= 0.8; img.data[o + 2] *= 0.8; changed++; }
  }
  if (!changed) { toast('No red eye found there. Click on the pupil.'); return; }
  g.putImageData(img, x0, y0);
  S().commit(replaceLayer(d, l.id, { ...l, canvas: c }), 'Red eye');
}

'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { ProUpsell, requirePro } from '@/components/ui/ProGate';
import { Toaster, toast } from '@/components/ui/Toast';
import { useProStatus, type ProTool } from '@/lib/billing/use-pro';
import { download, slug } from '@/lib/editor-actions';
import { SCENES } from '@/lib/scenes';
import * as A from '@/lib/compose/actions';
import * as AI from '@/lib/compose/ai-actions';
import { ADJUSTMENTS, FILTERS } from '@/lib/compose/adjust';
import { activeLayer, isRaster } from '@/lib/compose/doc';
import { OPEN_ACCEPT, RECENTS_EVENT, decodeToCanvas, deleteRecent, listRecents, loadRecent, openAsDoc, takePending, type RecentMeta } from '@/lib/compose/files';
import { useCompose, useComposePrefs } from '@/lib/compose/store';
import { useComposeUI } from '@/lib/compose/ui';
import { ComposeDialogs } from './Dialogs';
import { ContextMenu } from './ContextMenu';
import { MenuBar, type MenuItem } from './MenuBar';
import { Workspace } from './Workspace';
import { CollabBar, JoinGate } from './CollabUI';
import { closeDocument, saveNow, saveProjectFile, savePsd } from '@/lib/compose/save';
import { modelChoice, modelEnabled, setModelChoice } from '@/lib/segment';
import { panelIcons } from './MorePanels';
import { isShown, panelGroups, panelNames, workspacePresets, type PanelGroup } from '@/lib/compose/workspace-layout';

/** Photoshop's function keys for panels. */
const PANEL_KEYS: Partial<Record<PanelGroup, string>> = { brush: 'F5', color: 'F6', layers: 'F7', info: 'F8' };
import { OptionsBar, cancelTransform, commitTransform, selectionTools, startTransform, toolByKey, toolLabel } from './Tools';
import { ComposeViewport } from './Viewport';
import '@/components/editor/studio.css';
import './compose.css';

const S = () => useCompose.getState();
const dlg = (d: Parameters<ReturnType<typeof useComposeUI.getState>['setDialog']>[0]) => useComposeUI.getState().setDialog(d);
const pro = (tool: ProTool, run: () => unknown) => async () => { if (await requirePro(tool)) await run(); };

async function openFiles(files: File[], asLayers = false) {
  if (!files.length) return;
  try {
    if (asLayers && S().doc) {
      for (const f of files) A.pasteCanvas(await decodeToCanvas(f), f.name.replace(/\.[^.]+$/, ''));
      return;
    }
    S().setBusy('Opening…');
    const doc = await openAsDoc(files[0]);
    S().open(doc);
    for (const f of files.slice(1)) A.pasteCanvas(await decodeToCanvas(f), f.name.replace(/\.[^.]+$/, ''));
  } catch (e) {
    toast(e instanceof Error ? e.message : 'That file could not be opened.');
  } finally { S().setBusy(''); }
}

export async function openSample(id: string) {
  const scene = SCENES.find((s) => s.id === id);
  if (!scene) return;
  S().setBusy('Opening…');
  let blob: Blob | null = null;
  try {
    const r = await fetch(scene.src);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    blob = await r.blob();
  } catch {
    blob = null;
  } finally { S().setBusy(''); }
  if (!blob) { dlg({ id: 'sampleFailed', sample: id, name: scene.name }); return; }
  await openFiles([new File([blob], `${scene.name}.jpg`, { type: blob.type })]);
}

async function quickExport() {
  const d = S().doc;
  if (!d) return;
  const { encode } = await import('@/lib/compose/encode');
  S().setBusy('Exporting PNG…');
  try { download(await encode(d, { format: 'png', quality: 100, width: d.width, height: d.height, resample: 'high', transparent: true, matte: '#ffffff', colors: 256 }), `${slug(d.name)}.png`); }
  catch (e) { toast(e instanceof Error ? e.message : 'Export failed'); }
  finally { S().setBusy(''); }
}

/** Sends the flattened image to the Develop module as a new library photo. */
export async function sendToDevelop(go: (href: string) => void) {
  const d = S().doc;
  if (!d) return;
  const { flatten } = await import('@/lib/compose/render');
  const c = flatten(d, { background: '#ffffff' });
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  if (!blob) return;
  const { importFiles } = await import('@/lib/editor-actions');
  const [id] = await importFiles([new File([blob], `${d.name}.png`, { type: 'image/png' })]);
  if (id) go(`/editor?project=${id}`);
}

function useMenus(): { label: string; items: MenuItem[] }[] {
  const router = useRouter();
  const doc = useCompose((s) => s.doc);
  const past = useCompose((s) => s.past.length), future = useCompose((s) => s.future.length);
  const lastFilter = useCompose((s) => s.lastFilter);
  const [recents, setRecents] = useState<RecentMeta[]>([]);
  useEffect(() => {
    const load = () => listRecents().then(setRecents).catch(() => {});
    load();
    window.addEventListener(RECENTS_EVENT, load);
    return () => window.removeEventListener(RECENTS_EVENT, load);
  }, []);
  const no = !doc;
  const sel = !!doc?.selection;
  const l = doc ? activeLayer(doc) : null;
  const raster = isRaster(l);
  const filterGroups = [...new Set(FILTERS.map((f) => f.group))];
  const rulers = useComposeUI((st) => st.rulers);
  const hidden = useComposeUI((st) => st.hidePanels);
  const prefs = useComposePrefs();
  return [
    { label: 'File', items: [
      { label: 'New…', shortcut: 'Ctrl N', action: () => dlg({ id: 'new' }) },
      { label: 'Open…', shortcut: 'Ctrl O', action: () => document.getElementById('cx-open')?.click() },
      { label: 'Open recent', disabled: !recents.length, items: recents.slice(0, 12).map((r) => ({ label: r.name, action: () => void loadRecent(r.id).then((d) => d && S().open(d)) })) },
      { label: 'Place image…', shortcut: 'Ctrl Shift P', disabled: no, action: () => document.getElementById('cx-place')?.click() },
      { sep: true },
      { label: 'Close', shortcut: 'Ctrl W', disabled: no, action: () => void closeDocument() },
      { label: 'Save', shortcut: 'Ctrl S', disabled: no, action: () => void saveNow() },
      { label: 'Save project file (.chromalab)', disabled: no, action: () => void saveProjectFile() },
      { label: 'Save as PSD…', shortcut: 'Ctrl Shift S', disabled: no, action: () => void savePsd() },
      { label: 'Export', disabled: no, items: [
        { label: 'Quick export as PNG', shortcut: "Shift Ctrl '", action: () => void quickExport() },
        { label: 'Export as…', shortcut: 'Ctrl Alt Shift W', action: () => dlg({ id: 'export' }) },
        { label: 'Layers to files…', action: () => dlg({ id: 'exportLayers' }) },
      ] },
      { sep: true },
      { label: 'Open flattened copy in Develop…', disabled: no, action: () => dlg({ id: 'sendDevelop' }) },
    ] },
    { label: 'Edit', items: [
      { label: past ? `Undo ${S().label}` : 'Undo', shortcut: 'Ctrl Z', disabled: !past, action: () => S().undo() },
      { label: 'Redo', shortcut: 'Ctrl Shift Z', disabled: !future, action: () => S().redo() },
      { sep: true },
      { label: 'Cut', shortcut: 'Ctrl X', disabled: no || !raster, action: A.cut },
      { label: 'Copy', shortcut: 'Ctrl C', disabled: no || !raster, action: () => void A.copy() },
      { label: 'Copy merged', shortcut: 'Ctrl Shift C', disabled: no, action: () => void A.copy(true) },
      { label: 'Paste', shortcut: 'Ctrl V', disabled: no, action: () => void A.paste() },
      { label: 'Paste in place', shortcut: 'Ctrl Shift V', disabled: no, action: () => void A.paste(true) },
      { label: 'Clear', shortcut: 'Delete', disabled: no || !raster, action: () => A.clearSelected() },
      { sep: true },
      { label: 'Fill…', shortcut: 'Shift F5', disabled: no || !raster, action: () => dlg({ id: 'fill' }) },
      { label: 'Stroke…', disabled: !sel, action: () => dlg({ id: 'stroke' }) },
      { label: 'AI remove', pro: true, disabled: !sel, action: pro('remove', () => AI.aiRemove()) },
      { label: 'Content-aware fill', pro: true, disabled: !sel, action: pro('contentAware', () => A.contentAwareSelection()) },
      { sep: true },
      { label: 'Free transform', shortcut: 'Ctrl T', disabled: no || !raster, action: startTransform },
      { label: 'Transform', disabled: no || !raster, items: [
        { label: 'Rotate 180°', action: () => A.rotateLayer(180) },
        { label: 'Rotate 90° clockwise', action: () => A.rotateLayer(90) },
        { label: 'Rotate 90° counter clockwise', action: () => A.rotateLayer(-90) },
        { label: 'Flip horizontal', action: () => A.flipLayer('h') },
        { label: 'Flip vertical', action: () => A.flipLayer('v') },
      ] },
      { sep: true },
      { label: 'Keyboard shortcuts', action: () => dlg({ id: 'shortcuts' }) },
    ] },
    { label: 'Image', items: [
      { label: 'Adjustments', disabled: no || !raster, items: ADJUSTMENTS.map((a) => ({ label: `${a.label}…`, shortcut: a.kind === 'levels' ? 'Ctrl L' : a.kind === 'curves' ? 'Ctrl M' : a.kind === 'hueSat' ? 'Ctrl U' : a.kind === 'invert' ? 'Ctrl I' : undefined, action: () => a.kind === 'invert' ? A.adjustPixels({ kind: 'invert' }) : dlg({ id: 'adjust', kind: a.kind }) })) },
      { label: 'Desaturate', shortcut: 'Shift Ctrl U', disabled: no || !raster, action: A.desaturate },
      { label: 'Equalize', disabled: no || !raster, action: A.equalize },
      { label: 'Auto tone', shortcut: 'Ctrl Shift L', disabled: no || !raster, action: () => A.autoTone('tone') },
      { label: 'Auto contrast', shortcut: 'Ctrl Alt Shift L', disabled: no || !raster, action: () => A.autoTone('contrast') },
      { label: 'Auto color', shortcut: 'Ctrl Shift B', disabled: no || !raster, action: () => A.autoTone('color') },
      { sep: true },
      { label: 'Image size…', shortcut: 'Ctrl Alt I', disabled: no, action: () => dlg({ id: 'imageSize' }) },
      { label: 'Canvas size…', shortcut: 'Ctrl Alt C', disabled: no, action: () => dlg({ id: 'canvasSize' }) },
      { label: 'Image rotation', disabled: no, items: [
        { label: '180°', action: () => A.rotateCanvas(180) },
        { label: '90° clockwise', action: () => A.rotateCanvas(90) },
        { label: '90° counter clockwise', action: () => A.rotateCanvas(-90) },
        { label: 'Flip canvas horizontal', action: () => A.rotateCanvas(180, 'h') },
        { label: 'Flip canvas vertical', action: () => A.rotateCanvas(180, 'v') },
      ] },
      { label: 'Crop to selection', disabled: !sel, action: A.cropToSelection },
      { label: 'Trim transparent pixels', disabled: no, action: A.trim },
      { label: 'AI crop to subject', disabled: no, action: () => void AI.aiCropToSubject() },
      { sep: true },
      { label: 'Match color…', pro: true, disabled: no || !raster, action: pro('matchColor', () => dlg({ id: 'matchColor' })) },
      { label: 'Super zoom 2×', pro: true, disabled: no, action: pro('superZoom', () => A.superZoom(2)) },
    ] },
    { label: 'Layer', items: [
      { label: 'New layer', shortcut: 'Ctrl Shift N', disabled: no, action: A.newLayer },
      { label: 'Duplicate layer', disabled: !l, action: A.duplicateLayer },
      { label: 'Layer via copy', shortcut: 'Ctrl J', disabled: !l, action: () => A.layerVia(false) },
      { label: 'Layer via cut', shortcut: 'Shift Ctrl J', disabled: !sel || !raster, action: () => A.layerVia(true) },
      { label: 'Delete layer', disabled: !l || (doc?.layers.length ?? 0) < 2, action: () => A.deleteLayer() },
      { sep: true },
      { label: 'New adjustment layer', disabled: no, items: ADJUSTMENTS.map((a) => ({ label: `${a.label}…`, action: () => A.addAdjustment(a.kind) })) },
      { label: 'New fill layer with foreground color', disabled: no, action: () => A.fillLayer(S().fg) },
      { label: 'Layer mask', disabled: !l, items: [
        { label: 'Reveal all', disabled: !!l?.mask, action: () => A.addMask('reveal') },
        { label: 'Hide all', disabled: !!l?.mask, action: () => A.addMask('hide') },
        { label: 'Reveal selection', disabled: !!l?.mask || !sel, action: () => A.addMask('selection') },
        { label: 'Hide selection', disabled: !!l?.mask || !sel, action: () => A.addMask('hideSelection') },
        { sep: true },
        { label: 'Invert mask', disabled: !l?.mask, action: A.invertMask },
        { label: 'Apply mask', disabled: !l?.mask || !raster, action: () => A.deleteMask(true) },
        { label: 'Delete mask', disabled: !l?.mask, action: () => A.deleteMask(false) },
      ] },
      { label: l?.clip ? 'Release clipping mask' : 'Create clipping mask', shortcut: 'Ctrl Alt G', disabled: !l, action: A.toggleClip },
      { label: 'Layer style', disabled: !raster, items: [
        { label: 'Drop shadow…', action: () => dlg({ id: 'layerStyle', tab: 'shadow' }) },
        { label: 'Stroke…', action: () => dlg({ id: 'layerStyle', tab: 'stroke' }) },
        { label: 'Outer glow…', action: () => dlg({ id: 'layerStyle', tab: 'glow' }) },
        { label: 'Clear layer style', disabled: !l || !Object.keys(l.styles).length, action: () => l && A.updateLayer(l.id, { styles: {} }, 'Clear layer style') },
      ] },
      { label: 'Smart objects', disabled: !l || !raster, items: [
        { label: 'Convert to smart object', disabled: !!(l?.kind === 'pixel' && l.smart), action: () => A.convertToSmartObject() },
        { label: 'Replace contents…', disabled: !(l?.kind === 'pixel' && l.smart), action: () => document.getElementById('cx-replace-smart')?.click() },
        { label: 'Reset transform', disabled: !(l?.kind === 'pixel' && l.smart), action: A.resetSmartTransform },
        { label: 'Rasterize', disabled: !(l?.kind === 'pixel' && l.smart), action: A.rasterizeLayer },
      ] },
      { label: 'Rasterize', disabled: !l || (l.kind === 'pixel' && !l.smart) || l.kind === 'adjust', action: A.rasterizeLayer },
      { label: 'Arrange', disabled: !l, items: [
        { label: 'Bring to front', shortcut: 'Ctrl Shift ]', action: () => A.arrange('front') },
        { label: 'Bring forward', shortcut: 'Ctrl ]', action: () => A.arrange('forward') },
        { label: 'Send backward', shortcut: 'Ctrl [', action: () => A.arrange('backward') },
        { label: 'Send to back', shortcut: 'Ctrl Shift [', action: () => A.arrange('back') },
      ] },
      { sep: true },
      { label: 'Merge down', shortcut: 'Ctrl E', disabled: !l, action: A.mergeDown },
      { label: 'Merge visible', shortcut: 'Ctrl Shift E', disabled: no, action: A.mergeVisible },
      { label: 'Stamp visible', shortcut: 'Ctrl Alt Shift E', disabled: no, action: A.stampVisible },
      { label: 'Flatten image', disabled: no, action: A.flattenImage },
      { sep: true },
      { label: 'AI remove background', disabled: !raster, action: () => void A.removeBackground() },
      { label: 'AI clean edges', disabled: !raster || !l?.mask, action: () => AI.aiCleanEdges() },
      { label: 'AI background…', disabled: !raster, action: () => dlg({ id: 'aiBackground' }) },
      { label: 'Harmonize with layers below…', pro: true, disabled: !raster, action: pro('harmonize', () => dlg({ id: 'harmonize' })) },
    ] },
    { label: 'Select', items: [
      { label: 'All', shortcut: 'Ctrl A', disabled: no, action: A.selectAll },
      { label: 'Deselect', shortcut: 'Ctrl D', disabled: !sel, action: A.deselect },
      { label: 'Reselect', shortcut: 'Ctrl Shift D', disabled: no, action: A.reselect },
      { label: 'Inverse', shortcut: 'Ctrl Shift I', disabled: no, action: A.inverse },
      { sep: true },
      { label: 'AI subject', disabled: no, action: () => void A.smartSelect('subject') },
      { label: 'AI foreground (by depth)', disabled: no, action: () => void AI.aiSelectDepth('near') },
      { label: 'AI background (by depth)', disabled: no, action: () => void AI.aiSelectDepth('far') },
      { label: 'Sky', disabled: no, action: () => void A.smartSelect('sky') },
      { label: 'Focus area', disabled: no, action: () => void A.smartSelect('focus') },
      { label: 'Skin tones', disabled: no, action: () => void A.smartSelect('skin') },
      { label: 'Color range…', disabled: no, action: () => dlg({ id: 'colorRange' }) },
      { sep: true },
      { label: 'Modify', disabled: !sel, items: [
        { label: 'Border…', action: () => dlg({ id: 'modify', kind: 'border' }) },
        { label: 'Smooth…', action: () => dlg({ id: 'modify', kind: 'smooth' }) },
        { label: 'Expand…', action: () => dlg({ id: 'modify', kind: 'expand' }) },
        { label: 'Contract…', action: () => dlg({ id: 'modify', kind: 'contract' }) },
        { label: 'Feather…', shortcut: 'Shift F6', action: () => dlg({ id: 'modify', kind: 'feather' }) },
      ] },
      { label: 'Load layer pixels', disabled: !raster, action: () => l && A.selectLayerPixels(l.id) },
      { sep: true },
      { label: 'Cutout model', items: [
        { label: 'Accurate model (runs on this device)', checked: modelEnabled(), action: () => setModelChoice('on') },
        { label: 'Standard detector', checked: modelChoice() === 'off', action: () => setModelChoice('off') },
      ] },
    ] },
    { label: 'Filter', items: [
      { label: lastFilter ? `Last filter: ${FILTERS.find((f) => f.id === lastFilter.id)?.label}` : 'Last filter', shortcut: 'Ctrl F', disabled: !lastFilter || !raster, action: () => { const f = FILTERS.find((x) => x.id === lastFilter?.id); if (f && lastFilter) A.filterPixels(f.id, f.label, lastFilter.values); } },
      { sep: true },
      ...filterGroups.map((g) => ({ label: g, disabled: no || !raster, items: FILTERS.filter((f) => f.group === g).map((f) => ({ label: f.params.length ? `${f.label}…` : f.label, action: () => (f.params.length ? dlg({ id: 'filter', filter: f.id }) : A.filterPixels(f.id, f.label, {})) })) }) as MenuItem),
      { sep: true },
      { label: 'Smart filters', disabled: no || !raster, items: [
        { label: 'AI lens blur…', pro: true, action: pro('depthBlur', () => dlg({ id: 'depthBlur' })) },
        { label: 'AI fog…', pro: true, action: pro('aiFog', () => dlg({ id: 'aiFog' })) },
        { label: 'AI relight…', pro: true, action: pro('aiRelight', () => dlg({ id: 'aiRelight' })) },
        { label: 'Skin smoothing…', pro: true, action: pro('skinSmooth', () => dlg({ id: 'skinSmooth' })) },
        { label: 'Denoise…', pro: true, action: pro('denoise', () => dlg({ id: 'denoise' })) },
        { label: 'Sky replacement…', pro: true, action: pro('skyReplace', () => dlg({ id: 'skyReplace' })) },
      ] },
    ] },
    { label: 'AI', items: [
      { label: 'AI object select', shortcut: 'W', icon: 'sparkleFree', disabled: no, action: () => S().setTool('ai-select') },
      { label: 'AI select subject', disabled: no, action: () => void A.smartSelect('subject') },
      { label: 'AI select foreground', disabled: no, action: () => void AI.aiSelectDepth('near') },
      { label: 'AI select background', disabled: no, action: () => void AI.aiSelectDepth('far') },
      { sep: true },
      { label: 'AI remove background', disabled: !raster, action: () => void A.removeBackground() },
      { label: 'AI clean edges', disabled: !raster || !l?.mask, action: () => AI.aiCleanEdges() },
      { label: 'AI background…', disabled: !raster, action: () => dlg({ id: 'aiBackground' }) },
      { label: 'AI remove selection', pro: true, disabled: !sel, action: pro('remove', () => AI.aiRemove()) },
      { label: 'AI remove brush', shortcut: 'J', pro: true, disabled: no, action: () => S().setTool('remove') },
      { sep: true },
      { label: 'AI lens blur…', pro: true, disabled: no || !raster, action: pro('depthBlur', () => dlg({ id: 'depthBlur' })) },
      { label: 'AI fog…', pro: true, disabled: no || !raster, action: pro('aiFog', () => dlg({ id: 'aiFog' })) },
      { label: 'AI relight…', pro: true, disabled: no || !raster, action: pro('aiRelight', () => dlg({ id: 'aiRelight' })) },
      { label: 'AI crop to subject', disabled: no, action: () => void AI.aiCropToSubject() },
      { sep: true },
      { label: 'AI model', items: [
        { label: 'Accurate cutouts (runs on this device)', checked: modelEnabled(), action: () => setModelChoice('on') },
        { label: 'Standard detector', checked: modelChoice() === 'off', action: () => setModelChoice('off') },
      ] },
    ] },
    { label: 'View', items: [
      { label: 'Rulers', shortcut: 'Ctrl R', checked: rulers, disabled: no, action: () => useComposeUI.getState().setRulers(!rulers) },
      { label: 'Clear guides', disabled: no, action: () => useComposeUI.getState().setGuides({ v: [], h: [] }) },
      { label: 'New guide at center', disabled: no, items: [
        { label: 'Vertical', action: () => { const g = useComposeUI.getState().guides; useComposeUI.getState().setGuides({ ...g, v: [...g.v, Math.round((doc?.width ?? 0) / 2)] }); } },
        { label: 'Horizontal', action: () => { const g = useComposeUI.getState().guides; useComposeUI.getState().setGuides({ ...g, h: [...g.h, Math.round((doc?.height ?? 0) / 2)] }); } },
      ] },
      { sep: true },
      { label: 'Zoom in', shortcut: 'Ctrl +', disabled: no, action: () => useComposeUI.getState().view('in') },
      { label: 'Zoom out', shortcut: 'Ctrl −', disabled: no, action: () => useComposeUI.getState().view('out') },
      { label: 'Fit on screen', shortcut: 'Ctrl 0', disabled: no, action: () => useComposeUI.getState().view('fit') },
      { label: '100%', shortcut: 'Ctrl 1', disabled: no, action: () => useComposeUI.getState().view('actual') },
    ] },
    { label: 'Window', items: [
      ...panelGroups.map((id) => ({ label: panelNames[id], icon: panelIcons[id], shortcut: PANEL_KEYS[id], checked: isShown(prefs.workspace, id), action: () => prefs.togglePanel(id) }) as MenuItem),
      { sep: true },
      { label: 'Hide side panels', shortcut: 'F4', checked: hidden, action: () => useComposeUI.getState().toggleHidePanels() },
      { label: 'Workspace', items: [
        ...workspacePresets.map((p) => ({ label: p.label, action: () => prefs.setWorkspace(p.make()) })),
        { sep: true },
        { label: 'Reset Essentials', action: prefs.resetWorkspace },
      ] },
    ] },
    { label: 'Help', items: [
      { label: 'Keyboard shortcuts', action: () => dlg({ id: 'shortcuts' }) },
      { label: 'Academy lessons', action: () => router.push('/learn') },
    ] },
  ];
}

function useShortcuts() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.closest('textarea, select, [contenteditable], [data-app-modal], .cx-context, [role="menu"]') || (t.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'color', 'button'].includes((t as HTMLInputElement).type));
      if (e.defaultPrevented || typing) return;
      const d = S().doc;
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      const go = (fn: () => unknown) => { e.preventDefault(); void fn(); };
      if (mod && k === 'n' && !e.shiftKey) return go(() => dlg({ id: 'new' }));
      if (mod && k === 'o') return go(() => document.getElementById('cx-open')?.click());
      if (!d) return;
      if (e.key === 'Enter' && useComposeUI.getState().xf) return go(commitTransform);
      if (e.key === 'Escape' && useComposeUI.getState().xf) return go(cancelTransform);
      if (e.key === 'Enter' && S().tool === 'crop' && useComposeUI.getState().crop) return go(() => { const c = useComposeUI.getState().crop!; A.cropTo(c); const nd = S().doc!; useComposeUI.getState().setCrop({ x: 0, y: 0, w: nd.width, h: nd.height }); });
      if (mod) {
        if (k === 'z') return go(() => (e.shiftKey ? S().redo() : S().undo()));
        if (k === 'y') return go(() => S().redo());
        if (k === 's') return go(() => (e.shiftKey ? savePsd() : saveNow()));
        if (k === 'w' && e.altKey && e.shiftKey) return go(() => dlg({ id: 'export' }));
        if (k === 'w') return go(() => void closeDocument());
        if (k === 'a') return go(A.selectAll);
        if (k === 'd' && e.shiftKey) return go(A.reselect);
        if (k === 'd') return go(A.deselect);
        if (k === 'i' && e.shiftKey) return go(A.inverse);
        if (k === 'i' && e.altKey) return go(() => dlg({ id: 'imageSize' }));
        if (k === 'c' && e.altKey) return go(() => dlg({ id: 'canvasSize' }));
        if (k === 'i') return go(() => A.adjustPixels({ kind: 'invert' }));
        if (k === 'j') return go(() => A.layerVia(e.shiftKey));
        if (k === 'r') return go(() => useComposeUI.getState().setRulers(!useComposeUI.getState().rulers));
        if (k === "'" && e.shiftKey) return go(quickExport);
        if (e.key === 'Enter' && S().tool === 'pen' && useComposeUI.getState().path) return go(() => A.pathToSelection(useComposeUI.getState().path!));
        if (e.key === 'Backspace' || e.key === 'Delete') return go(() => A.fill('background'));
        if (k === 'n' && e.shiftKey) return go(A.newLayer);
        if (k === 'e' && e.altKey && e.shiftKey) return go(A.stampVisible);
        if (k === 'e' && e.shiftKey) return go(A.mergeVisible);
        if (k === 'e') return go(A.mergeDown);
        if (k === 'g' && e.altKey) return go(A.toggleClip);
        if (k === 't') return go(startTransform);
        if (k === 'l' && e.shiftKey && e.altKey) return go(() => A.autoTone('contrast'));
        if (k === 'l' && e.shiftKey) return go(() => A.autoTone('tone'));
        if (k === 'b' && e.shiftKey) return go(() => A.autoTone('color'));
        if (k === 'l') return go(() => dlg({ id: 'adjust', kind: 'levels' }));
        if (k === 'm') return go(() => dlg({ id: 'adjust', kind: 'curves' }));
        if (k === 'u' && e.shiftKey) return go(A.desaturate);
        if (k === 'u') return go(() => dlg({ id: 'adjust', kind: 'hueSat' }));
        if (k === 'c') return go(() => A.copy(e.shiftKey));
        if (k === 'x') return go(A.cut);
        if (k === 'v') return; // handled by the paste event
        if (k === 'p' && e.shiftKey) return go(() => document.getElementById('cx-place')?.click());
        if (k === 'f') return go(() => { const lf = S().lastFilter, f = FILTERS.find((x) => x.id === lf?.id); if (f && lf) A.filterPixels(f.id, f.label, lf.values); });
        if (k === '0') return go(() => useComposeUI.getState().view('fit'));
        if (k === '1') return go(() => useComposeUI.getState().view('actual'));
        if (k === '=' || k === '+') return go(() => useComposeUI.getState().view('in'));
        if (k === '-') return go(() => useComposeUI.getState().view('out'));
        if (k === ']') return go(() => A.arrange(e.shiftKey ? 'front' : 'forward'));
        if (k === '[') return go(() => A.arrange(e.shiftKey ? 'back' : 'backward'));
        return;
      }
      if (e.key === 'F5' && e.shiftKey) return go(() => dlg({ id: 'fill' }));
      if (e.key === 'F6' && e.shiftKey) return go(() => dlg({ id: 'modify', kind: 'feather' }));
      if ((e.key === 'Delete' || e.key === 'Backspace') && e.altKey) return go(() => A.fill('foreground'));
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (S().tool === 'polygon-lasso') return;
        if (S().tool === 'pen' && useComposeUI.getState().path) return go(() => useComposeUI.getState().setPath(null));
        return go(A.deleteKey);
      }
      if (S().tool === 'remove' && useComposeUI.getState().removeMask && !e.metaKey && !e.ctrlKey) {
        if (e.key === 'Enter') return go(pro('remove', AI.removePainted));
        if (e.key === 'Escape') return go(() => useComposeUI.getState().setRemoveMask(null));
      }
      if (e.key === 'Escape' && S().tool === 'pen' && useComposeUI.getState().path) return go(() => { const p = useComposeUI.getState().path!; if (!p.closed) useComposeUI.getState().setPath({ ...p }); S().setTool('move'); });
      if (e.key === 'F4') return go(() => useComposeUI.getState().toggleHidePanels());
      const panelKey = !mod && !e.shiftKey && !e.altKey && (Object.keys(PANEL_KEYS) as PanelGroup[]).find((id) => PANEL_KEYS[id] === e.key);
      if (panelKey) return go(() => useComposePrefs.getState().togglePanel(panelKey));
      if (e.key === '[' || e.key === ']') return go(() => { const s = S().opts.size; S().setOpts({ size: Math.max(1, Math.min(1000, Math.round(e.key === ']' ? s * 1.15 + 1 : s / 1.15 - 1))) }); });
      if (k === 'x' && !e.altKey) return go(() => S().setColors(S().bg, S().fg));
      if (k === 'd' && !e.altKey) return go(() => S().setColors('#000000', '#ffffff'));
      if (e.key.startsWith('Arrow') && S().tool === 'move') {
        const l = activeLayer(d);
        if (!l || l.locked) return;
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        return go(() => A.updateLayer(l.id, A.moveOffsets(l, isRaster(l) ? l.x : 0, isRaster(l) ? l.y : 0, l.mask?.x ?? 0, l.mask?.y ?? 0, dx, dy, S().maskEdit), 'Nudge'));
      }
      if (!e.altKey && /^[a-z]$/.test(k) && toolByKey(k, e.shiftKey)) e.preventDefault();
    };
    const paste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea')) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      e.preventDefault();
      if (file) { if (S().doc) void openFiles([file], true); else void openFiles([file]); }
      else if (S().doc) void A.paste();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('paste', paste);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('paste', paste); };
  }, []);
}

/** Saves the open document to recents a few seconds after it changes. */
function useAutosave() {
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const unsub = useCompose.subscribe((s, p) => {
      if (!s.doc || s.doc === p.doc || s.past === p.past && s.future === p.future) return;
      clearTimeout(t);
      t = setTimeout(() => void saveNow(true), 2500);
    });
    const flush = () => { if (S().doc) void saveNow(true); };
    window.addEventListener('pagehide', flush);
    return () => { unsub(); clearTimeout(t); window.removeEventListener('pagehide', flush); };
  }, []);
}

function Home() {
  const [recents, setRecents] = useState<RecentMeta[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [now, setNow] = useState(0);
  useEffect(() => {
    const load = () => listRecents().then((r) => {
      setRecents(r);
      setNow(Date.now());
      setUrls((old) => { Object.values(old).forEach((u) => URL.revokeObjectURL(u)); return Object.fromEntries(r.map((x) => [x.id, URL.createObjectURL(x.thumb)])); });
    }).catch(() => {});
    load();
    window.addEventListener(RECENTS_EVENT, load);
    return () => window.removeEventListener(RECENTS_EVENT, load);
  }, []);
  const ago = (t: number) => { const m = Math.round((now - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
  return (
    <div className="cx-home">
      <aside className="cx-home-side">
        <button type="button" className="btn btn-primary" onClick={() => dlg({ id: 'new' })}><Icon name="newFile" size={16} />New file</button>
        <button type="button" className="btn btn-secondary" onClick={() => document.getElementById('cx-open')?.click()}><Icon name="open" size={16} />Open</button>
        <p className="muted cx-home-note">Opens JPEG, PNG, WebP, AVIF, HEIC, TIFF, PSD and camera RAW. Drop files anywhere.</p>
      </aside>
      <main className="cx-home-main">
        <section aria-labelledby="cx-recent">
          <h2 id="cx-recent">Recent</h2>
          {recents.length ? (
            <ul className="cx-recent-grid">
              {recents.map((r) => (
                <li key={r.id} className="cx-recent">
                  <button type="button" className="cx-recent-open" onClick={() => void loadRecent(r.id).then((d) => (d ? S().open(d) : toast('That document is no longer available.')))}>
                    <span className="cx-recent-thumb">{/* eslint-disable-next-line @next/next/no-img-element -- local blob thumbnails */}
                      {urls[r.id] && <img src={urls[r.id]} alt="" />}</span>
                    <span className="cx-recent-name">{r.name}</span>
                    <span className="cx-recent-meta mono">{r.width} × {r.height} · {r.layers} {r.layers === 1 ? 'layer' : 'layers'} · {ago(r.updatedAt)}</span>
                  </button>
                  <button type="button" className="icon-btn cx-recent-del" aria-label={`Remove ${r.name} from recent documents`} onClick={() => void deleteRecent(r.id)}><Icon name="trash" size={14} /></button>
                </li>
              ))}
            </ul>
          ) : <p className="muted">Documents you open here are kept on this device and listed here.</p>}
        </section>
        <section aria-labelledby="cx-samples">
          <h2 id="cx-samples">Start from a sample photo</h2>
          <ul className="cx-sample-grid">
            {SCENES.slice(0, 8).map((s) => (
              <li key={s.id}><button type="button" className="cx-sample" onClick={() => void openSample(s.id)}>
                <Image src={s.src} alt="" width={240} height={160} />
                <span>{s.name}</span>
              </button></li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}

export function Compose() {
  const doc = useCompose((s) => s.doc);
  const busy = useCompose((s) => s.busy);
  const tool = useCompose((s) => s.tool);
  const zoom = useComposeUI((s) => s.zoom);
  const cursor = useComposeUI((s) => s.cursor);
  const panels = useComposeUI((s) => s.panels);
  const menus = useMenus();
  const [dragging, setDragging] = useState(false);
  const opened = useRef(false);
  useProStatus();
  useShortcuts();
  useAutosave();

  // an image handed over from Develop
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const pending = takePending();
    if (pending) S().open(pending);
  }, []);

  return (
    <div className={`cx-app ${dragging ? 'is-dropping' : ''}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); void openFiles([...e.dataTransfer.files], !!S().doc); }}>
      <JoinGate />
      <header className="cx-top">
        <Link className="brand" href="/" aria-label="ChromaLab home"><Image src="/brand/mark-64.png" width={22} height={22} alt="" priority /></Link>
        <MenuBar menus={menus} />
        <nav className="modules cx-modules" aria-label="Modules">
          <Link href="/editor?view=library" className="module">Library</Link>
          <Link href="/editor?view=library" className="module hide-sm">Develop</Link>
          <span className="module is-active" aria-current="page">Compose</span>
        </nav>
        <CollabBar />
        {doc && <button type="button" className="btn btn-primary btn-sm cx-export" onClick={() => dlg({ id: 'export' })}><Icon name="download" size={14} /><span className="hide-sm">Export</span></button>}
      </header>
      {doc ? <>
        <OptionsBar />
        <Workspace>
          <div className="cx-center">
            <div className="cx-doctabs" role="tablist" aria-label="Open documents">
              <div className="cx-doctab" role="tab" aria-selected="true">
                <span>{doc.name}</span><span className="mono muted">{Math.round(zoom * 100)}%</span>
                <button type="button" className="icon-btn" aria-label={`Close ${doc.name}`} onClick={() => void closeDocument()}><Icon name="x" size={13} /></button>
              </div>
              <span className="cx-grow" />
              <button type="button" className="btn btn-quiet btn-sm cx-panels-toggle" aria-pressed={panels} onClick={() => useComposeUI.getState().setPanels(!panels)}><Icon name="layers" size={15} />Layers</button>
            </div>
            <div className="cx-canvas-region">
              <ComposeViewport />
              {doc.selection && selectionTools.includes(tool) && <div className="cx-selection-actions" role="group" aria-label="Selection actions">
                <button type="button" className="btn btn-secondary btn-sm" disabled={!activeLayer(doc) || !!activeLayer(doc)?.mask}
                  onClick={() => A.addMask('selection')}><Icon name="masks" size={14} />Create mask</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void pro('remove', () => void AI.aiRemove())()}><Icon name="dust" size={14} />AI Remove</button>
                <button type="button" className="btn btn-quiet btn-sm" onClick={() => A.layerVia(false)}>Layer via copy</button>
                <button type="button" className="btn btn-quiet btn-sm" onClick={A.cropToSelection}>Crop</button>
                <button type="button" className="btn btn-quiet btn-sm" onClick={A.inverse}>Invert</button>
                <button type="button" className="btn btn-quiet btn-sm" onClick={A.deselect}>Deselect</button>
              </div>}
            </div>
            <footer className="cx-status mono">
              <span>{Math.round(zoom * 100)}%</span>
              <span>{doc.width} × {doc.height} px</span>
              <span className="hide-sm">{doc.layers.length} {doc.layers.length === 1 ? 'layer' : 'layers'}</span>
              {cursor && <span className="hide-sm">X {cursor.x} Y {cursor.y}</span>}
              <span className="cx-grow" />
              <span>{toolLabel(tool)}</span>
            </footer>
          </div>
        </Workspace>
      </> : <Home />}
      <input id="cx-open" type="file" accept={OPEN_ACCEPT} multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { void openFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
      <input id="cx-replace-smart" type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) A.replaceSmartContents(await decodeToCanvas(f)); }} />
      <input id="cx-place" type="file" accept={OPEN_ACCEPT} multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { void openFiles([...(e.target.files ?? [])], true); e.target.value = ''; }} />
      <ComposeDialogs />
      <ContextMenu />
      {busy && <div className="cx-busy" role="status"><span className="cx-spinner" aria-hidden="true" />{busy}</div>}
      {dragging && <div className="cx-drop" aria-hidden="true">{doc ? 'Drop to add as layers' : 'Drop to open'}</div>}
      <ProUpsell />
      <Toaster />
    </div>
  );
}


'use client';

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as A from '@/lib/compose/actions';
import { activeLayer, ctx2d, isRaster } from '@/lib/compose/doc';
import { ADJUSTMENTS } from '@/lib/compose/adjust';
import { brushDefaults, useCompose, useComposePrefs } from '@/lib/compose/store';
import type { IconName } from '@/components/ui/icon-data';
import { useComposeUI } from '@/lib/compose/ui';
import { Items, type MenuItem } from './MenuBar';
import { ALL_TOOLS, GROUPS, pick, selectionTools, startTransform } from './Tools';
import { BrushPanel } from './BrushPanel';
import { dockEdges, findPanel, findStack, panelGroups, panelNames, type DockEdge, type PanelGroup } from '@/lib/compose/workspace-layout';

const S = () => useCompose.getState();
const UI = () => useComposeUI.getState();
const dlg = (d: Parameters<ReturnType<typeof useComposeUI.getState>['setDialog']>[0]) => UI().setDialog(d);

function canvasItems(at: { x: number; y: number } | null): MenuItem[] {
  const d = S().doc;
  if (!d) return [];
  const tool = S().tool, l = activeLayer(d), sel = !!d.selection, raster = isRaster(l);
  const path = UI().path;
  const items: MenuItem[] = [];
  if (tool === 'pen' && path?.pts.length) {
    items.push(
      { label: 'Make selection', shortcut: 'Ctrl Enter', action: () => A.pathToSelection(path) },
      { label: 'Fill path', action: () => A.fillPath(path) },
      { label: 'Stroke path', action: () => A.strokePath(path) },
      { label: 'Create shape layer', action: () => A.pathToShapeLayer(path) },
      { label: path.closed ? 'Open path' : 'Close path', action: () => UI().setPath({ ...path, closed: !path.closed }) },
      { label: 'Delete path', action: () => UI().setPath(null) },
      { sep: true },
    );
  }
  if (sel) {
    items.push(
      { label: 'Deselect', shortcut: 'Ctrl D', action: A.deselect },
      { label: 'Select inverse', shortcut: 'Shift Ctrl I', action: A.inverse },
      { label: 'Feather…', shortcut: 'Shift F6', action: () => dlg({ id: 'modify', kind: 'feather' }) },
      { label: 'Expand…', action: () => dlg({ id: 'modify', kind: 'expand' }) },
      { label: 'Contract…', action: () => dlg({ id: 'modify', kind: 'contract' }) },
      { sep: true },
      { label: 'Layer via copy', shortcut: 'Ctrl J', disabled: !raster, action: () => A.layerVia(false) },
      { label: 'Layer via cut', shortcut: 'Shift Ctrl J', disabled: !raster, action: () => A.layerVia(true) },
      { label: 'Add mask from selection', disabled: !l || !!l.mask, action: () => A.addMask('selection') },
      { sep: true },
      { label: 'Fill…', shortcut: 'Shift F5', disabled: !raster, action: () => dlg({ id: 'fill' }) },
      { label: 'Stroke…', action: () => dlg({ id: 'stroke' }) },
      { label: 'Content-aware fill', pro: true, disabled: !raster, action: () => void import('@/components/ui/ProGate').then(async ({ requirePro }) => { if (await requirePro('contentAware')) await A.contentAwareSelection(); }) },
      { label: 'Clear', shortcut: 'Delete', disabled: !raster, action: () => A.clearSelected() },
      { sep: true },
    );
  } else {
    items.push(
      { label: 'Select all', shortcut: 'Ctrl A', action: A.selectAll },
      { label: 'Select subject', action: () => void A.smartSelect('subject') },
      { label: 'Select sky', action: () => void A.smartSelect('sky') },
      { label: 'Reselect', shortcut: 'Shift Ctrl D', action: A.reselect },
      { sep: true },
    );
  }
  // layers under the pointer, like Photoshop's move-tool menu
  if (at) {
    const hits = [...d.layers].reverse().filter((x) => {
      if (!isRaster(x) || !x.visible) return false;
      const px = Math.floor(at.x - x.x), py = Math.floor(at.y - x.y);
      if (px < 0 || py < 0 || px >= x.canvas.width || py >= x.canvas.height) return false;
      return ctx2d(x.canvas).getImageData(px, py, 1, 1).data[3] > 10;
    });
    if (hits.length) items.push({ label: 'Select layer', items: hits.map((x) => ({ label: x.name, checked: x.id === d.activeId, action: () => A.setActive(x.id) })) });
  }
  items.push(
    { label: 'Free transform', shortcut: 'Ctrl T', disabled: !raster, action: startTransform },
    { label: 'Paste', shortcut: 'Ctrl V', action: () => void A.paste() },
    { label: 'Undo', shortcut: 'Ctrl Z', disabled: !S().past.length, action: () => S().undo() },
  );
  return items;
}

export function layerItems(id: string): MenuItem[] {
  const d = S().doc;
  const l = d?.layers.find((x) => x.id === id);
  if (!d || !l) return [];
  const raster = isRaster(l);
  return [
    { label: 'Duplicate layer', shortcut: 'Ctrl J', action: A.duplicateLayer },
    { label: 'Delete layer', disabled: d.layers.length < 2, action: () => A.deleteLayer(id) },
    { label: 'Rename layer…', action: () => dlg({ id: 'renameLayer', layerId: id }) },
    { label: l.visible ? 'Hide layer' : 'Show layer', action: () => A.updateLayer(id, { visible: !l.visible }, l.visible ? 'Hide layer' : 'Show layer') },
    { label: l.locked ? 'Unlock layer' : 'Lock layer', action: () => A.updateLayer(id, { locked: !l.locked }, 'Lock layer') },
    { sep: true },
    { label: 'Select pixels', disabled: !raster, action: () => A.selectLayerPixels(id) },
    { label: 'Layer style', disabled: !raster, items: [
      { label: 'Drop shadow…', action: () => dlg({ id: 'layerStyle', tab: 'shadow' }) },
      { label: 'Stroke…', action: () => dlg({ id: 'layerStyle', tab: 'stroke' }) },
      { label: 'Outer glow…', action: () => dlg({ id: 'layerStyle', tab: 'glow' }) },
      { label: 'Clear layer style', action: () => A.updateLayer(id, { styles: {} }, 'Clear layer style') },
    ] },
    { label: 'Convert to smart object', disabled: !raster || (l.kind === 'pixel' && !!l.smart), action: () => A.convertToSmartObject(id) },
    ...(l.kind === 'pixel' && l.smart ? [
      { label: 'Replace contents…', action: () => document.getElementById('cx-replace-smart')?.click() },
      { label: 'Reset transform', action: A.resetSmartTransform },
    ] as MenuItem[] : []),
    { label: l.kind === 'pixel' && l.smart ? 'Rasterize smart object' : 'Rasterize layer', disabled: (l.kind === 'pixel' && !l.smart) || l.kind === 'adjust', action: A.rasterizeLayer },
    { sep: true },
    ...(l.mask ? [
      { label: l.mask.enabled ? 'Disable layer mask' : 'Enable layer mask', action: () => A.updateLayer(id, { mask: { ...l.mask!, enabled: !l.mask!.enabled } }, 'Toggle mask') },
      { label: l.mask.linked === false ? 'Link layer and mask' : 'Unlink layer and mask', action: () => A.toggleMaskLink(id) },
      { label: 'Invert layer mask', action: A.invertMask },
      { label: 'Apply layer mask', disabled: !raster, action: () => A.deleteMask(true) },
      { label: 'Delete layer mask', action: () => A.deleteMask(false) },
    ] as MenuItem[] : [
      { label: 'Add layer mask', action: () => A.addMask(d.selection ? 'selection' : 'reveal') },
    ] as MenuItem[]),
    { label: l.clip ? 'Release clipping mask' : 'Create clipping mask', shortcut: 'Ctrl Alt G', action: A.toggleClip },
    { sep: true },
    { label: 'Merge down', shortcut: 'Ctrl E', action: A.mergeDown },
    { label: 'Merge visible', shortcut: 'Shift Ctrl E', action: A.mergeVisible },
    { label: 'Flatten image', action: A.flattenImage },
    { label: 'Remove background', disabled: !raster, action: () => void A.removeBackground() },
  ];
}

export function groupItems(id: string): MenuItem[] {
  const d = S().doc, g = d?.groups?.find((x) => x.id === id);
  if (!d || !g) return [];
  const count = d.layers.filter((l) => l.groupId === id).length;
  return [
    { label: 'Select group', action: () => A.selectGroup(id), disabled: !count },
    { label: g.visible ? 'Hide group' : 'Show group', action: () => A.updateGroup(id, { visible: !g.visible }) },
    { label: 'Duplicate group', action: () => A.duplicateGroup(id) },
    { label: 'Merge group', disabled: !count, action: () => A.mergeGroup(id) },
    { sep: true },
    { label: 'Ungroup layers', shortcut: 'Shift Ctrl G', action: () => A.ungroup(id) },
    { label: 'Delete group only', action: () => A.deleteGroup(id, false) },
    { label: 'Delete group and contents', disabled: count >= d.layers.length, action: () => A.deleteGroup(id, true) },
  ];
}

const edgeName = (e: DockEdge) => e[0].toUpperCase() + e.slice(1);

/** Docking options for the toolbox (`tools`), one panel (`panel:<id>`) or a tab group (`stack:<id>`). */
function dockItems(id: string): MenuItem[] {
  const prefs = useComposePrefs.getState(), w = prefs.workspace;
  if (id === 'tools') return dockEdges.map((edge) => ({ label: `Dock tools ${edge}`, checked: w.tools === edge, action: () => prefs.moveTools(edge) }));
  if (id.startsWith('panel:')) {
    const panel = id.slice(6) as PanelGroup;
    if (!panelGroups.includes(panel)) return [];
    const at = findPanel(w, panel);
    if (!at) return [];
    const name = panelNames[panel];
    return [
      { label: `Close ${name}`, action: () => prefs.closePanel(panel) },
      { label: `Move ${name} to its own group`, disabled: at.stack.tabs.length < 2, action: () => prefs.movePanel(panel, { edge: at.edge, before: w.docks[at.edge][at.index + 1]?.id }) },
      { sep: true },
      ...dockEdges.map((edge) => ({ label: `Dock ${name} ${edge}`, action: () => prefs.movePanel(panel, { edge }) })),
    ];
  }
  const at = findStack(w, id.slice(6));
  if (!at) return [];
  const s = at.stack, name = s.tabs.map((t) => panelNames[t]).join(', ');
  return [
    { label: s.iconic ? 'Expand to panel' : 'Collapse to icons', action: () => prefs.updateStack(s.id, { iconic: !s.iconic, folded: false }) },
    { label: s.folded ? 'Expand' : 'Minimize', disabled: s.iconic, action: () => prefs.updateStack(s.id, { folded: !s.folded }) },
    { label: 'Reset size', disabled: !s.size, action: () => prefs.updateStack(s.id, { size: undefined }) },
    { sep: true },
    { label: 'Move', items: dockEdges.map((edge) => ({ label: `${edgeName(edge)} dock`, checked: edge === at.edge, action: () => prefs.moveStack(s.id, edge) })) },
    { label: 'Move up', disabled: at.index === 0, action: () => prefs.moveStack(s.id, at.edge, w.docks[at.edge][at.index - 1]?.id) },
    { label: 'Move down', disabled: at.index >= w.docks[at.edge].length - 1, action: () => prefs.moveStack(s.id, at.edge, w.docks[at.edge][at.index + 2]?.id) },
    { sep: true },
    ...(s.tabs.length > 1 ? [{ label: `Close ${panelNames[s.active]}`, action: () => prefs.closePanel(s.active) }] : []),
    { label: s.tabs.length > 1 ? 'Close tab group' : `Close ${name}`, action: () => prefs.closeStack(s.id) },
  ];
}

function toolItems(id: string): MenuItem[] {
  const t = ALL_TOOLS.find((x) => x.id === id);
  if (!t) return [];
  return [
    { label: t.label, icon: t.icon, shortcut: t.key, checked: S().tool === t.id, action: () => void pick(t) },
    { sep: true },
    { label: 'Reset tool options', action: () => S().setOpts({ ...brushDefaults, tolerance: 32, feather: 0, selectMode: 'new' }) },
    { label: 'Keyboard shortcuts', action: () => dlg({ id: 'shortcuts' }) },
  ];
}

export function ContextMenu() {
  const menu = useComposeUI((s) => s.menu);
  const ref = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const items = useMemo<MenuItem[]>(() => {
    if (!menu || menu.kind === 'brush') return [];
    if (menu.kind === 'canvas') return canvasItems(menu.doc);
    if (menu.kind === 'layer') return layerItems(menu.id!);
    if (menu.kind === 'tool') return toolItems(menu.id!);
    if (menu.kind === 'adjustments') return ADJUSTMENTS.map((item) => ({
      label: item.label, icon: item.icon as IconName,
      action: () => { A.addAdjustment(item.kind); useComposePrefs.getState().revealPanel('properties'); },
    }));
    if (menu.kind === 'dock') return dockItems(menu.id!);
    if (menu.kind === 'layerGroup') return groupItems(menu.id!);
    const isSelection = selectionTools.some((id) => id === menu.id);
    const group = isSelection ? ALL_TOOLS.filter(({ id }) => selectionTools.includes(id)) :
      GROUPS.find((tools) => tools.some(({ id }) => id === menu.id)) ?? [];
    const choices: MenuItem[] = group.map((tool) => ({
      label: tool.label, icon: tool.icon, shortcut: tool.key, pro: tool.pro,
      checked: S().tool === tool.id, action: () => void pick(tool),
    }));
    const doc = S().doc;
    if (isSelection) choices.push(
      { sep: true },
      { label: 'Select subject', icon: 'subject', action: () => void A.smartSelect('subject'), disabled: !S().doc },
      { label: 'Remove background', action: () => void A.removeBackground(), disabled: !doc || !isRaster(activeLayer(doc)) },
    );
    return choices;
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node) && !(e.target as Element | null)?.closest?.('.cx-brush-trigger')) UI().setMenu(null); };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault(); e.stopPropagation();
      UI().setMenu(null); opener.current?.focus();
    };
    const blur = () => UI().setMenu(null);
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', esc, true);
    window.addEventListener('blur', blur);
    window.addEventListener('resize', blur);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', esc, true);
      window.removeEventListener('blur', blur);
      window.removeEventListener('resize', blur);
    };
  }, [menu]);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!menu || !node) return;
    const { width, height } = node.getBoundingClientRect();
    node.style.left = `${Math.max(8, Math.min(menu.x - (menu.align === 'left' ? width : 0), window.innerWidth - width - 8))}px`;
    node.style.top = `${Math.max(8, Math.min(menu.y - (menu.align === 'above' ? height : 0), window.innerHeight - height - 8))}px`;
    const active = document.activeElement;
    if (active instanceof HTMLElement && !node.contains(active)) opener.current = active;
    node.querySelector<HTMLElement>(menu.kind === 'brush' ? 'input:not(:disabled)' : '.cx-menu-item:not(:disabled)')?.focus({ preventScroll: true });
  }, [menu, items]);
  if (!menu || (!items.length && menu.kind !== 'brush')) return null;
  return (
    <div ref={ref} className="cx-context" data-brush={menu.kind === 'brush' || undefined} onContextMenu={(e) => e.preventDefault()}>
      {menu.kind === 'brush' ? <BrushPanel showActions={menu.doc ? () => UI().setMenu({ ...menu, kind: 'canvas' }) : undefined} /> :
        <Items items={items} close={() => { UI().setMenu(null); opener.current?.focus(); }} depth={0} />}
    </div>
  );
}

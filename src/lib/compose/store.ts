'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Doc } from './doc';
import type { Overrides } from './render';
import type { SelectMode } from './selection';
import type { Brush, BrushTip, ToneRange } from './paint';
import {
  closeStack, defaultWorkspace, dockPanel, moveStack, removePanel, restoreWorkspace, showPanel, togglePanel, updateStack,
  type DockEdge, type DockTarget, type PanelGroup, type PanelStack, type WorkspaceLayout,
} from './workspace-layout';
export type { PanelGroup } from './workspace-layout';

export type ToolId =
  | 'move' | 'marquee' | 'ellipse-marquee' | 'lasso' | 'polygon-lasso' | 'ai-select' | 'object-select' | 'quick-select' | 'wand'
  | 'crop' | 'eyedropper' | 'spot-heal' | 'heal' | 'remove' | 'clone'
  | 'brush' | 'pencil' | 'eraser' | 'magic-eraser' | 'gradient' | 'bucket' | 'red-eye' | 'pen'
  | 'blur' | 'sharpen' | 'smudge' | 'dodge' | 'burn' | 'sponge'
  | 'text' | 'rect' | 'ellipse' | 'polygon' | 'star' | 'line' | 'hand' | 'zoom';

type Entry = { doc: Doc; label: string };
const LIMIT = 40;

export type ToolOptions = {
  size: number; hardness: number; opacity: number; flow: number;
  tip: BrushTip; spacing: number;
  selectMode: SelectMode; feather: number; tolerance: number; contiguous: boolean; sampleAll: boolean; removeEach?: boolean; objectMode?: 'lasso' | 'rect';
  autoSelect: boolean; range: ToneRange; saturate: boolean;
  gradientType: 'linear' | 'radial'; gradientToTransparent: boolean;
  shapeFill: boolean; shapeStroke: boolean; strokeWidth: number; radius: number;
  cropAspect: string; sampleSize: 1 | 3 | 5; cloneAligned: boolean;
  font: string; fontSize: number; sides: number;
};

export const brushDefaults = { size: 40, hardness: 70, opacity: 100, flow: 100, tip: 'round', spacing: 12 } as const;
export type BrushPreset = { id: string; name: string; settings: Pick<ToolOptions, keyof typeof brushDefaults> };
export const stampTools: ToolId[] = ['brush', 'eraser', 'pencil', 'clone', 'heal'];
export const brushSettingsTools: ToolId[] = [...stampTools, 'remove', 'spot-heal', 'quick-select', 'blur', 'sharpen', 'smudge', 'dodge', 'burn', 'sponge', 'red-eye'];

export function brushForTool(tool: ToolId, options: ToolOptions): Brush {
  const fixed = tool === 'remove' || tool === 'spot-heal';
  return {
    size: options.size,
    opacity: options.opacity,
    hardness: tool === 'pencil' ? 100 : fixed ? 90 : options.hardness,
    flow: fixed ? 100 : options.flow,
    tip: stampTools.includes(tool) ? options.tip : 'round',
    spacing: stampTools.includes(tool) ? options.spacing : undefined,
  };
}

type State = {
  doc: Doc | null;
  past: Entry[]; future: Entry[]; label: string;
  tool: ToolId; fg: string; bg: string;
  opts: ToolOptions;
  /** painting goes into the active layer's mask */
  maskEdit: boolean;
  ov: Overrides;
  busy: string;
  lastFilter: { id: string; values: Record<string, number> } | null;
  savedSelection: Doc['selection'];
  open: (doc: Doc) => void;
  close: () => void;
  /** Records a history step. */
  commit: (doc: Doc, label: string) => void;
  /** Replaces the document without a history step (selection of the active layer, etc.). */
  patch: (doc: Doc) => void;
  undo: () => void; redo: () => void; jump: (index: number) => void;
  setTool: (t: ToolId) => void;
  setOpts: (p: Partial<ToolOptions>) => void;
  setColors: (fg: string, bg: string) => void;
  setMaskEdit: (v: boolean) => void;
  setOv: (ov: Overrides) => void;
  setBusy: (b: string) => void;
};

export const useCompose = create<State>()((set, get) => ({
  doc: null, past: [], future: [], label: 'Open',
  tool: 'brush', fg: '#ffffff', bg: '#000000',
  opts: {
    ...brushDefaults,
    selectMode: 'new', feather: 0, tolerance: 32, contiguous: true, sampleAll: true,
    autoSelect: false, range: 'midtones', saturate: false,
    gradientType: 'linear', gradientToTransparent: false,
    shapeFill: true, shapeStroke: false, strokeWidth: 4, radius: 0,
    cropAspect: 'free', sampleSize: 3, cloneAligned: true,
    font: 'Inter Tight', fontSize: 72, sides: 5,
  },
  maskEdit: false, ov: {}, busy: '', lastFilter: null, savedSelection: null,
  open: (doc) => set({ doc, past: [], future: [], label: 'Open', maskEdit: false, ov: {}, tool: get().tool === 'crop' ? 'move' : get().tool }),
  close: () => set({ doc: null, past: [], future: [], ov: {}, maskEdit: false }),
  commit: (doc, label) => set((s) => {
    if (!s.doc) return { doc, label };
    const past = [...s.past, { doc: s.doc, label: s.label }];
    return { doc, label, past: past.length > LIMIT ? past.slice(past.length - LIMIT) : past, future: [], savedSelection: doc.selection ?? s.savedSelection };
  }),
  patch: (doc) => set({ doc }),
  undo: () => set((s) => {
    const prev = s.past[s.past.length - 1];
    if (!prev || !s.doc) return s;
    return { doc: prev.doc, label: prev.label, past: s.past.slice(0, -1), future: [{ doc: s.doc, label: s.label }, ...s.future], ov: {} };
  }),
  redo: () => set((s) => {
    const next = s.future[0];
    if (!next || !s.doc) return s;
    return { doc: next.doc, label: next.label, past: [...s.past, { doc: s.doc, label: s.label }], future: s.future.slice(1), ov: {} };
  }),
  jump: (index) => set((s) => {
    if (!s.doc) return s;
    const all = [...s.past, { doc: s.doc, label: s.label }, ...s.future];
    const at = all[index];
    if (!at) return s;
    return { doc: at.doc, label: at.label, past: all.slice(0, index), future: all.slice(index + 1), ov: {} };
  }),
  setTool: (tool) => set({ tool, ov: {} }),
  setOpts: (p) => set((s) => ({ opts: { ...s.opts, ...p } })),
  setColors: (fg, bg) => set({ fg, bg }),
  setMaskEdit: (maskEdit) => set({ maskEdit }),
  setOv: (ov) => set({ ov }),
  setBusy: (busy) => set({ busy }),
}));

/** Panel layout preferences that persist between visits. */
type Prefs = {
  recent: string[];
  brushPresets: BrushPreset[];
  workspace: WorkspaceLayout;
  moveTools: (edge: DockEdge) => void;
  movePanel: (panel: PanelGroup, target: DockTarget) => void;
  moveStack: (id: string, edge: DockEdge, before?: string) => void;
  updateStack: (id: string, patch: Partial<PanelStack>) => void;
  closeStack: (id: string) => void;
  closePanel: (panel: PanelGroup) => void;
  resizeDock: (edge: DockEdge, size: number) => void;
  /** Shows a panel and brings it to the front of its stack. */
  revealPanel: (panel: PanelGroup) => void;
  /** Window menu: shows a hidden panel, brings a buried one forward, or closes a visible one. */
  togglePanel: (panel: PanelGroup) => void;
  addBrushPreset: (preset: BrushPreset) => void;
  deleteBrushPreset: (id: string) => void;
  pushRecent: (c: string) => void; resetWorkspace: () => void;
  setWorkspace: (layout: WorkspaceLayout) => void;
};
export const useComposePrefs = create<Prefs>()(persist((set) => {
  const layout = (fn: (w: WorkspaceLayout) => WorkspaceLayout) => set((s) => ({ workspace: fn(s.workspace) }));
  return {
    recent: [], brushPresets: [],
    workspace: defaultWorkspace(),
    moveTools: (tools) => layout((w) => ({ ...w, tools })),
    movePanel: (panel, target) => layout((w) => dockPanel(w, panel, target)),
    moveStack: (id, edge, before) => layout((w) => moveStack(w, id, edge, before)),
    updateStack: (id, patch) => layout((w) => updateStack(w, id, patch)),
    closeStack: (id) => layout((w) => closeStack(w, id)),
    closePanel: (panel) => layout((w) => removePanel(w, panel)),
    resizeDock: (edge, size) => layout((w) => ({ ...w, dockSizes: { ...w.dockSizes, [edge]: size } })),
    revealPanel: (panel) => layout((w) => showPanel(w, panel)),
    togglePanel: (panel) => layout((w) => togglePanel(w, panel)),
    pushRecent: (c) => set((s) => ({ recent: [c, ...s.recent.filter((x) => x !== c)].slice(0, 12) })),
    addBrushPreset: (preset) => set((s) => ({ brushPresets: s.brushPresets.length < 12 ? [...s.brushPresets, preset] : s.brushPresets })),
    deleteBrushPreset: (id) => set((s) => ({ brushPresets: s.brushPresets.filter((p) => p.id !== id) })),
    resetWorkspace: () => set({ workspace: defaultWorkspace() }),
    setWorkspace: (workspace) => set({ workspace }),
  };
}, {
  name: 'chromalab-compose-prefs',
  version: 4,
  partialize: (s) => ({ recent: s.recent, brushPresets: s.brushPresets, workspace: s.workspace }),
  // older versions stored a flat panel list; their layout is replaced by the new default
  migrate: (state, version) => {
    const saved = (state ?? {}) as Partial<Prefs>;
    return { recent: saved.recent ?? [], brushPresets: saved.brushPresets ?? [], workspace: version >= 4 ? restoreWorkspace(saved.workspace) : defaultWorkspace() } as Prefs;
  },
  merge: (persisted, current) => {
    const saved = (persisted ?? {}) as Partial<Prefs>;
    return { ...current, ...saved, workspace: restoreWorkspace(saved.workspace) };
  },
}));

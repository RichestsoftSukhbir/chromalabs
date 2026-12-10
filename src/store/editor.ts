'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Engine, Histogram, ImageSource } from '@/lib/engine/engine';
import {
  applyPartial, blendRecipes, cloneRecipe, defaultRecipe, recipesEqual, pickGroups,
  type DeepPartialRecipe, type Recipe, type SliderKey, type SettingGroupId,
} from '@/lib/recipe/recipe';
import { createHistory, goTo, pushHistory, type HistoryState } from '@/lib/recipe/history';
import type { Snapshot } from '@/lib/storage';

export type SectionId = 'basic' | 'curves' | 'mixer' | 'grading' | 'detail' | 'optics' | 'geometry' | 'effects' | 'calibration';
/** kept for lessons written against the first version */
export type LegacySectionId = 'light';
export type LeftTab = 'presets' | 'history' | 'recipe' | 'snapshots';
export type Sheet = '' | 'adjust' | LeftTab | 'task';
export type Tool = 'none' | 'crop' | 'heal' | 'mask';
export type CompareMode = 'off' | 'split' | 'side';
export type ScopeKind = 'histogram' | 'waveform' | 'parade' | 'vectorscope';

/** Limits the controls a lesson or exercise exposes. Null means everything is available. */
export type Restriction = { sections: (SectionId | LegacySectionId)[]; keys?: (SliderKey | string)[]; tools?: Tool[] } | null;

export type SourceInfo = {
  name: string;
  width: number;
  height: number;
  origW: number;
  origH: number;
  kind: 'file' | 'scene' | 'exercise';
  sceneId?: string;
  raw?: boolean;
  /** small CPU copy of the original, for pickers and auto tools */
  sample: ImageData;
};

type View = { fit: boolean; zoom: number; px: number; py: number };
type PresetBlend = { base: Recipe; target: Recipe; name: string; amount: number } | null;
export type BrushSettings = { size: number; feather: number; flow: number; erase: boolean };
export type SpotSettings = { kind: 'heal' | 'clone' | 'redeye'; size: number; feather: number; opacity: number };

type EditorState = {
  engine: Engine | null;
  image: ImageSource | null;
  source: SourceInfo | null;
  projectId: string | null;
  name: string;

  recipe: Recipe;
  preview: Recipe | null;
  history: HistoryState;
  presetBlend: PresetBlend;
  restriction: Restriction;
  snapshots: Snapshot[];

  view: View;
  compare: CompareMode;
  split: { on: boolean; x: number };
  holding: boolean;
  picking: boolean;
  histogram: (Histogram & { px: Uint8Array; w: number; h: number }) | null;
  leftTab: LeftTab;
  sheet: Sheet;
  tool: Tool;
  activeMask: string | null;
  showMask: boolean;
  activeSpot: string | null;
  visualizeSpots: boolean;
  brush: BrushSettings;
  spot: SpotSettings;
  tick: number;

  setEngine: (e: Engine | null) => void;
  setImage: (image: ImageSource, info: Omit<SourceInfo, 'sample'>, opts?: { recipe?: Recipe; projectId?: string | null; snapshots?: Snapshot[] }) => void;
  clearImage: () => void;
  setName: (n: string) => void;

  live: (mutate: (r: Recipe) => void) => void;
  commit: (label: string) => void;
  replace: (r: Recipe, label: string) => void;
  setPreview: (r: Recipe | null) => void;
  applyPreset: (name: string, partial: DeepPartialRecipe) => void;
  setPresetAmount: (amount: number, commit?: boolean) => void;
  pasteSettings: (from: Recipe, groups: SettingGroupId[]) => void;
  undo: () => void;
  redo: () => void;
  goto: (i: number) => void;

  setRestriction: (r: Restriction) => void;
  setSnapshots: (s: Snapshot[]) => void;
  setView: (v: Partial<View>) => void;
  setCompare: (c: CompareMode) => void;
  setSplit: (s: Partial<{ on: boolean; x: number }>) => void;
  setHolding: (on: boolean) => void;
  setPicking: (on: boolean) => void;
  setHistogram: (h: EditorState['histogram']) => void;
  setLeftTab: (t: LeftTab) => void;
  setSheet: (s: Sheet) => void;
  setTool: (t: Tool) => void;
  setActiveMask: (id: string | null) => void;
  setShowMask: (on: boolean) => void;
  setActiveSpot: (id: string | null) => void;
  setVisualizeSpots: (on: boolean) => void;
  setBrush: (b: Partial<BrushSettings>) => void;
  setSpot: (b: Partial<SpotSettings>) => void;
  redraw: () => void;
};

function makeSample(image: ImageSource): ImageData {
  const sw = Math.min(512, image.width), sh = Math.max(1, Math.round((sw * image.height) / image.width));
  const c = document.createElement('canvas');
  c.width = sw; c.height = sh;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image as CanvasImageSource, 0, 0, sw, sh);
  return g.getImageData(0, 0, sw, sh);
}

export const useEditor = create<EditorState>()((set, get) => ({
  engine: null,
  image: null,
  source: null,
  projectId: null,
  name: 'Untitled',

  recipe: defaultRecipe(),
  preview: null,
  history: createHistory(defaultRecipe()),
  presetBlend: null,
  restriction: null,
  snapshots: [],

  view: { fit: true, zoom: 1, px: 0, py: 0 },
  compare: 'off',
  split: { on: false, x: 0.5 },
  holding: false,
  picking: false,
  histogram: null,
  leftTab: 'presets',
  sheet: '',
  tool: 'none',
  activeMask: null,
  showMask: false,
  activeSpot: null,
  visualizeSpots: false,
  brush: { size: 0.04, feather: 60, flow: 80, erase: false },
  spot: { kind: 'heal', size: 0.02, feather: 40, opacity: 100 },
  tick: 0,

  setEngine: (engine) => set({ engine }),

  setImage: (image, info, opts = {}) => {
    const recipe = opts.recipe ? cloneRecipe(opts.recipe) : defaultRecipe();
    const history = createHistory(defaultRecipe());
    set({
      image,
      source: { ...info, sample: makeSample(image) },
      projectId: opts.projectId ?? null,
      name: info.name,
      recipe,
      history: opts.recipe && !recipesEqual(recipe, defaultRecipe()) ? pushHistory(history, 'Restored edit', recipe) : history,
      preview: null,
      presetBlend: null,
      view: { fit: true, zoom: 1, px: 0, py: 0 },
      split: { on: false, x: 0.5 },
      compare: 'off',
      picking: false,
      tool: 'none',
      activeMask: null,
      activeSpot: null,
      snapshots: opts.snapshots ?? [],
    });
  },

  clearImage: () => set({ image: null, source: null, projectId: null, histogram: null, recipe: defaultRecipe(), history: createHistory(defaultRecipe()), presetBlend: null, tool: 'none', activeMask: null, activeSpot: null, snapshots: [] }),
  setName: (name) => set({ name: name.slice(0, 120) }),

  live: (mutate) => {
    const r = cloneRecipe(get().recipe);
    mutate(r);
    set({ recipe: r });
  },

  commit: (label) => {
    const { history, recipe, presetBlend } = get();
    set({ history: pushHistory(history, label, recipe), presetBlend: label === 'Preset amount' ? presetBlend : null });
  },

  replace: (r, label) => {
    set({ recipe: cloneRecipe(r), preview: null });
    get().commit(label);
  },

  setPreview: (preview) => set({ preview }),

  applyPreset: (name, partial) => {
    const { presetBlend, recipe } = get();
    // re-applying while the amount slider is showing replaces the last preset rather than stacking
    const base = presetBlend ? presetBlend.base : recipe;
    const target = applyPartial(base, partial);
    set({ recipe: cloneRecipe(target), preview: null });
    get().commit(`Preset: ${name}`);
    set({ presetBlend: { base: cloneRecipe(base), target, name, amount: 100 } });
  },

  setPresetAmount: (amount, commit = false) => {
    const pb = get().presetBlend;
    if (!pb) return;
    set({ recipe: blendRecipes(pb.base, pb.target, amount / 100), presetBlend: { ...pb, amount } });
    if (commit) get().commit('Preset amount');
  },

  pasteSettings: (from, groups) => {
    set({ recipe: pickGroups(from, get().recipe, groups) });
    get().commit('Paste settings');
  },

  undo: () => {
    const h = get().history;
    if (h.index === 0) return;
    const next = goTo(h, h.index - 1);
    set({ history: next, recipe: cloneRecipe(next.entries[next.index].recipe), presetBlend: null, preview: null });
  },
  redo: () => {
    const h = get().history;
    if (h.index >= h.entries.length - 1) return;
    const next = goTo(h, h.index + 1);
    set({ history: next, recipe: cloneRecipe(next.entries[next.index].recipe), presetBlend: null, preview: null });
  },
  goto: (i) => {
    const next = goTo(get().history, i);
    set({ history: next, recipe: cloneRecipe(next.entries[next.index].recipe), presetBlend: null, preview: null });
  },

  setRestriction: (restriction) => set({ restriction }),
  setSnapshots: (snapshots) => set({ snapshots }),
  setView: (v) => set((s) => ({ view: { ...s.view, ...v } })),
  setCompare: (compare) => set((s) => ({ compare, split: { ...s.split, on: compare === 'split' } })),
  setSplit: (v) => set((s) => ({ split: { ...s.split, ...v }, compare: v.on === undefined ? s.compare : v.on ? 'split' : 'off' })),
  setHolding: (holding) => set({ holding }),
  setPicking: (picking) => set({ picking }),
  setHistogram: (histogram) => set({ histogram }),
  setLeftTab: (leftTab) => set({ leftTab }),
  setSheet: (sheet) => set({ sheet }),
  setTool: (tool) => set((s) => ({
    tool,
    picking: false,
    showMask: tool === 'mask' ? s.showMask : false,
    view: tool === 'crop' || s.tool === 'crop' ? { ...s.view, fit: true, px: 0, py: 0 } : s.view,
  })),
  setActiveMask: (activeMask) => set({ activeMask }),
  setShowMask: (showMask) => set({ showMask }),
  setActiveSpot: (activeSpot) => set({ activeSpot }),
  setVisualizeSpots: (visualizeSpots) => set({ visualizeSpots }),
  setBrush: (b) => set((s) => ({ brush: { ...s.brush, ...b } })),
  setSpot: (b) => set((s) => ({ spot: { ...s.spot, ...b } })),
  redraw: () => set((s) => ({ tick: s.tick + 1 })),
}));

/** The recipe currently on screen: a hovered preset preview wins over the committed recipe. */
export const useShownRecipe = () => useEditor((s) => s.preview ?? s.recipe);

export function isAllowed(restriction: Restriction, section: SectionId, key?: string) {
  if (!restriction) return true;
  const sections = restriction.sections.map((s) => (s === 'light' ? 'basic' : s));
  if (!sections.includes(section)) return false;
  if (!key || !restriction.keys) return true;
  return restriction.keys.includes(key);
}

export const toolAllowed = (restriction: Restriction, tool: Tool) => !restriction || (restriction.tools ?? []).includes(tool);

// ---------- preferences that outlive a session ----------
type Prefs = {
  favorites: SliderKey[];
  openSections: Partial<Record<SectionId, boolean>>;
  scope: ScopeKind;
  showFilmstrip: boolean;
  clipboard: { recipe: Recipe; groups: SettingGroupId[] } | null;
  toggleFavorite: (k: SliderKey) => void;
  setSectionOpen: (id: SectionId, open: boolean) => void;
  setScope: (s: ScopeKind) => void;
  setShowFilmstrip: (v: boolean) => void;
  setClipboard: (c: Prefs['clipboard']) => void;
};

export const usePrefs = create<Prefs>()(persist((set) => ({
  favorites: ['exposure', 'contrast', 'highlights', 'shadows'],
  openSections: { basic: true },
  scope: 'histogram',
  showFilmstrip: true,
  clipboard: null,
  toggleFavorite: (k) => set((s) => ({ favorites: s.favorites.includes(k) ? s.favorites.filter((x) => x !== k) : [...s.favorites, k].slice(-16) })),
  setSectionOpen: (id, open) => set((s) => ({ openSections: { ...s.openSections, [id]: open } })),
  setScope: (scope) => set({ scope }),
  setShowFilmstrip: (showFilmstrip) => set({ showFilmstrip }),
  setClipboard: (clipboard) => set({ clipboard }),
}), { name: 'chromalab.prefs', version: 1 }));

// Development only: lets end-to-end tests drive the editor from the browser console.
if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
  const w = window as unknown as { __chromalab?: object };
  w.__chromalab = { ...(w.__chromalab ?? {}), useEditor };
}

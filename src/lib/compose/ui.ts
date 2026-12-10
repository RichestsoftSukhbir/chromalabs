'use client';

import { create } from 'zustand';
import type { AdjustKind, FilterId } from './adjust';

export type DialogId =
  | { id: 'new' } | { id: 'export' } | { id: 'imageSize' } | { id: 'canvasSize' } | { id: 'shortcuts' }
  | { id: 'filter'; filter: FilterId } | { id: 'adjust'; kind: AdjustKind }
  | { id: 'colorRange' } | { id: 'modify'; kind: 'expand' | 'contract' | 'feather' | 'border' | 'smooth' }
  | { id: 'fill' } | { id: 'stroke' } | { id: 'skyReplace' } | { id: 'matchColor' } | { id: 'depthBlur' } | { id: 'skinSmooth' }
  | { id: 'denoise' } | { id: 'harmonize' } | { id: 'layerStyle'; tab: 'shadow' | 'stroke' | 'glow' } | { id: 'exportLayers' }
  | { id: 'renameLayer'; layerId: string }
  | { id: 'aiFog' } | { id: 'aiRelight' } | { id: 'aiBackground' }
  | { id: 'psdLoss'; losses: string[] } | { id: 'saveFailed'; error: string } | { id: 'sampleFailed'; sample: string; name: string } | { id: 'sendDevelop' };

export type Box = { x: number; y: number; w: number; h: number };
export type Xf = { layerId: string; box: Box; m: DOMMatrix };
export type ViewCmd = { kind: 'fit' | 'actual' | 'in' | 'out'; n: number } | { kind: 'center'; x: number; y: number; zoom?: number; n: number };
export type Anchor = { x: number; y: number; hin: { x: number; y: number } | null; hout: { x: number; y: number } | null };
export type PenPath = { pts: Anchor[]; closed: boolean };
export type MenuAt = { x: number; y: number; doc: { x: number; y: number } | null; kind: 'canvas' | 'layer' | 'tool' | 'group' | 'layerGroup' | 'brush' | 'adjustments' | 'dock'; id?: string; align?: 'left' | 'above' };

type UI = {
  dialog: DialogId | null;
  xf: Xf | null;
  crop: Box | null;
  viewCmd: ViewCmd | null;
  zoom: number;
  cursor: { x: number; y: number } | null;
  panels: boolean;
  hidePanels: boolean;
  path: PenPath | null;
  guides: { v: number[]; h: number[] };
  rulers: boolean;
  viewRect: Box | null;
  menu: MenuAt | null;
  setPath: (p: PenPath | null) => void;
  /** Areas painted with the AI remove brush, waiting to be removed together (red, document size). */
  removeMask: HTMLCanvasElement | null;
  setRemoveMask: (c: HTMLCanvasElement | null) => void;
  setGuides: (g: { v: number[]; h: number[] }) => void;
  setRulers: (v: boolean) => void;
  setMenu: (m: MenuAt | null) => void;
  setDialog: (d: DialogId | null) => void;
  setXf: (x: Xf | null) => void;
  setCrop: (c: Box | null) => void;
  view: (kind: 'fit' | 'actual' | 'in' | 'out') => void;
  center: (x: number, y: number, zoom?: number) => void;
  setZoom: (z: number) => void;
  setCursor: (c: { x: number; y: number } | null) => void;
  setPanels: (v: boolean) => void;
  toggleHidePanels: () => void;
};

export const useComposeUI = create<UI>()((set, get) => ({
  dialog: null, xf: null, crop: null, viewCmd: null, zoom: 1, cursor: null, panels: false,
  path: null, guides: { v: [], h: [] }, rulers: false, viewRect: null, menu: null,
  setPath: (path) => set({ path }),
  removeMask: null,
  setRemoveMask: (removeMask) => set({ removeMask }),
  setGuides: (guides) => set({ guides }),
  setRulers: (rulers) => set({ rulers }),
  setMenu: (menu) => set({ menu }),
  setDialog: (dialog) => set({ dialog }),
  setXf: (xf) => set({ xf }),
  setCrop: (crop) => set({ crop }),
  view: (kind) => set({ viewCmd: { kind, n: (get().viewCmd?.n ?? 0) + 1 } }),
  center: (x, y, zoom) => set({ viewCmd: { kind: 'center', x, y, zoom, n: (get().viewCmd?.n ?? 0) + 1 } }),
  setZoom: (zoom) => set({ zoom }),
  setCursor: (cursor) => set({ cursor }),
  setPanels: (panels) => set({ panels }),
  hidePanels: false,
  toggleHidePanels: () => set({ hidePanels: !get().hidePanels }),
}));

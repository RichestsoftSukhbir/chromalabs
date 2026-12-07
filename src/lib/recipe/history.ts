import { cloneRecipe, recipesEqual, type Recipe } from './recipe';

export type HistoryEntry = { label: string; recipe: Recipe; t: number };
export type HistoryState = { entries: HistoryEntry[]; index: number };

const MAX = 200;
const MERGE_MS = 1500;

export const createHistory = (initial: Recipe, label = 'Original'): HistoryState => ({
  entries: [{ label, recipe: cloneRecipe(initial), t: 0 }],
  index: 0,
});

/** Adds a step. Repeated nudges of the same control within a short window collapse into one step. */
export function pushHistory(h: HistoryState, label: string, recipe: Recipe, now = Date.now()): HistoryState {
  const prev = h.entries[h.index];
  if (recipesEqual(prev.recipe, recipe)) return h;
  const entries = h.entries.slice(0, h.index + 1);
  if (h.index > 0 && prev.label === label && now - prev.t < MERGE_MS) {
    entries[entries.length - 1] = { label, recipe: cloneRecipe(recipe), t: now };
    return { entries, index: entries.length - 1 };
  }
  entries.push({ label, recipe: cloneRecipe(recipe), t: now });
  while (entries.length > MAX) entries.shift();
  return { entries, index: entries.length - 1 };
}

export const goTo = (h: HistoryState, i: number): HistoryState => ({ ...h, index: Math.max(0, Math.min(h.entries.length - 1, i)) });
export const canUndo = (h: HistoryState) => h.index > 0;
export const canRedo = (h: HistoryState) => h.index < h.entries.length - 1;

'use client';

// User presets and learning progress, kept in localStorage.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Preset } from '@/lib/recipe/presets';

type LibraryState = {
  presets: Preset[];
  addPreset: (p: Preset) => void;
  removePreset: (id: string) => void;
  renamePreset: (id: string, name: string) => void;
};

export const useLibrary = create<LibraryState>()(persist((set) => ({
  presets: [],
  addPreset: (p) => set((s) => ({ presets: [p, ...s.presets].slice(0, 500) })),
  removePreset: (id) => set((s) => ({ presets: s.presets.filter((p) => p.id !== id) })),
  renamePreset: (id, name) => set((s) => ({ presets: s.presets.map((p) => (p.id === id ? { ...p, name } : p)) })),
}), { name: 'chromalab.presets', version: 1 }));

export type Attempt = { score: number; passed: boolean; at: number; deltaE?: number };
export type ActivityProgress = { attempts: Attempt[]; best: number; completed: boolean; hintsUsed: number };

type ProgressState = {
  activities: Record<string, ActivityProgress>;
  bookmarks: string[];
  /** finished unit steps, e.g. "exposure:learn", "exposure:quiz", "exposure:assignment" */
  steps: Record<string, number>;
  lessonPages: Record<string, number>;
  activeLesson: string | null;
  quizReview: Record<string, number[]>;
  recordAnswer: (unit: string, question: number, correct: boolean) => void;
  setLessonPage: (unit: string, page: number) => void;
  xp: number;
  /** local dates (YYYY-MM-DD) with any learning activity, newest last */
  days: string[];
  record: (id: string, a: Attempt) => void;
  useHint: (id: string) => void;
  toggleBookmark: (id: string) => void;
  completeStep: (step: string, xp: number) => boolean;
  addXp: (n: number) => void;
  reset: () => void;
};

const empty = (): ActivityProgress => ({ attempts: [], best: 0, completed: false, hintsUsed: 0 });
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const touch = (days: string[]) => (days.at(-1) === today() ? days : [...days, today()].slice(-120));

/** Consecutive days up to today (or yesterday, so a streak survives until midnight). */
export function streakOf(days: string[]): number {
  if (!days.length) return 0;
  const set = new Set(days);
  const d = new Date();
  if (!set.has(today())) d.setDate(d.getDate() - 1);
  let n = 0;
  for (;;) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!set.has(key)) return n;
    n++;
    d.setDate(d.getDate() - 1);
  }
}

export const useProgress = create<ProgressState>()(persist((set, get) => ({
  activities: {},
  bookmarks: [],
  steps: {},
  lessonPages: {},
  activeLesson: null,
  quizReview: {},
  recordAnswer: (unit, question, correct) => set((state) => {
    const questions = state.quizReview[unit] ?? [];
    if (correct === !questions.includes(question)) return state;
    return { quizReview: {
      ...state.quizReview,
      [unit]: correct ? questions.filter((item) => item !== question) : [...questions, question],
    }, days: touch(state.days) };
  }),
  setLessonPage: (unit, page) => set((s) => ({ activeLesson: unit, lessonPages: { ...s.lessonPages, [unit]: page } })),
  xp: 0,
  days: [],
  record: (id, a) => set((s) => {
    const cur = s.activities[id] ?? empty();
    return { days: touch(s.days), activities: { ...s.activities, [id]: { ...cur, attempts: [...cur.attempts, a].slice(-50), best: Math.max(cur.best, a.score), completed: cur.completed || a.passed } } };
  }),
  useHint: (id) => set((s) => {
    const cur = s.activities[id] ?? empty();
    return { activities: { ...s.activities, [id]: { ...cur, hintsUsed: cur.hintsUsed + 1 } } };
  }),
  toggleBookmark: (id) => set((s) => ({ bookmarks: s.bookmarks.includes(id) ? s.bookmarks.filter((b) => b !== id) : [...s.bookmarks, id] })),
  /** Marks a step done; XP is only awarded the first time. Returns true when newly completed. */
  completeStep: (step, xp) => {
    if (get().steps[step]) { set((s) => ({ days: touch(s.days) })); return false; }
    set((s) => ({ steps: { ...s.steps, [step]: Date.now() }, xp: s.xp + xp, days: touch(s.days) }));
    return true;
  },
  addXp: (n) => set((s) => ({ xp: s.xp + n, days: touch(s.days) })),
  reset: () => set({ activities: {}, bookmarks: [], steps: {}, lessonPages: {}, activeLesson: null, quizReview: {}, xp: 0, days: [] }),
}), { name: 'chromalab.progress', version: 2, migrate: (old) => ({ steps: {}, xp: 0, days: [], ...(old as object) }) as unknown as ProgressState }));

export type Album = { id: string; name: string; ids: string[] };

type AlbumState = {
  albums: Album[];
  create: (name: string, ids?: string[]) => string;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
  add: (id: string, photoIds: string[]) => void;
  take: (id: string, photoIds: string[]) => void;
  forget: (photoIds: string[]) => void;
};

export const useAlbums = create<AlbumState>()(persist((set) => ({
  albums: [],
  create: (name, ids = []) => {
    const id = `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ albums: [...s.albums, { id, name: name.slice(0, 60) || 'Album', ids: [...new Set(ids)] }] }));
    return id;
  },
  rename: (id, name) => set((s) => ({ albums: s.albums.map((a) => (a.id === id ? { ...a, name: name.slice(0, 60) } : a)) })),
  remove: (id) => set((s) => ({ albums: s.albums.filter((a) => a.id !== id) })),
  add: (id, photoIds) => set((s) => ({ albums: s.albums.map((a) => (a.id === id ? { ...a, ids: [...new Set([...a.ids, ...photoIds])] } : a)) })),
  take: (id, photoIds) => set((s) => ({ albums: s.albums.map((a) => (a.id === id ? { ...a, ids: a.ids.filter((x) => !photoIds.includes(x)) } : a)) })),
  forget: (photoIds) => set((s) => ({ albums: s.albums.map((a) => ({ ...a, ids: a.ids.filter((x) => !photoIds.includes(x)) })) })),
}), { name: 'chromalab.albums', version: 1 }));

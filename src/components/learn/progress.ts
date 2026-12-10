'use client';

import type { Unit } from '@/content/course';
import { useProgress } from '@/store/library';

export type StepId = 'learn' | 'quiz' | 'practice' | 'assignment';
export const STEPS: { id: StepId; label: string }[] = [
  { id: 'learn', label: 'Learn' },
  { id: 'quiz', label: 'Quick check' },
  { id: 'practice', label: 'Practice' },
  { id: 'assignment', label: 'Assignment' },
];

type P = Pick<ReturnType<typeof useProgress.getState>, 'steps' | 'activities'>;

export function stepDone(p: P, unit: Unit, step: StepId) {
  if (step === 'practice') return !!p.activities[unit.practice]?.completed;
  return !!p.steps[`${unit.id}:${step}`];
}

export function unitStatus(p: P, unit: Unit) {
  const done = Object.fromEntries((['learn', 'quiz', 'practice', 'assignment'] as StepId[]).map((s) => [s, stepDone(p, unit, s)])) as Record<StepId, boolean>;
  const count = Object.values(done).filter(Boolean).length;
  const next: StepId = (['learn', 'quiz', 'practice', 'assignment'] as StepId[]).find((s) => !done[s]) ?? 'assignment';
  return { done, count, coreComplete: done.learn && done.quiz, complete: count === 4, next };
}

export function levelFor(xp: number) {
  // 100 XP for level 2, then each level needs 50 more than the last
  let level = 1, need = 100, acc = 0;
  while (xp >= acc + need) { acc += need; level++; need += 50; }
  return { level, into: xp - acc, need };
}

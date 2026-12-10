import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('Academy answer review', () => {
  it('keeps existing progress, saves missed questions once, and removes them after a correct answer', async () => {
    const data = new Map([['chromalab.progress', JSON.stringify({
      version: 2,
      state: { xp: 40, steps: { 'exposure:learn': 1 } },
    })]]);
    vi.stubGlobal('window', { localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    } });

    const { useProgress } = await import('@/store/library');
    const { recordAnswer } = useProgress.getState();
    expect(useProgress.getState().xp).toBe(40);
    expect(useProgress.getState().steps['exposure:learn']).toBe(1);
    recordAnswer('exposure', 0, false);
    recordAnswer('exposure', 0, false);
    recordAnswer('exposure', 1, false);
    recordAnswer('white-balance', 0, false);
    expect(useProgress.getState().quizReview.exposure).toEqual([0, 1]);
    expect(JSON.parse(data.get('chromalab.progress')!).state.quizReview['white-balance']).toEqual([0]);
    recordAnswer('exposure', 0, true);
    expect(useProgress.getState().quizReview.exposure).toEqual([1]);
    expect(useProgress.getState().quizReview['white-balance']).toEqual([0]);
  });
});

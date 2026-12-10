// Picks the WebGL 2 engine when the browser has it, and the basic processor engine otherwise.

import { CpuEngine } from './cpu-engine';
import { Engine } from './engine';

export function createEngine(canvas: HTMLCanvasElement | OffscreenCanvas): Engine {
  try { return new Engine(canvas); }
  catch { return new CpuEngine(canvas) as unknown as Engine; }
}

/** True for the basic engine, which handles the Basic panel, curves and crop only. */
export const isBasicEngine = (e: unknown) => !!(e as { basic?: boolean } | null)?.basic;

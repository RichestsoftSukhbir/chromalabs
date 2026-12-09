'use client';

// Accurate cutouts with an on-device segmentation model (BiRefNet lite, MIT licence).
// Photos never leave the browser: only the model file is fetched, once, then cached.

import { resizeMask, type Img, type SoftMask } from './vision';
import type { SegmentReply } from './segment.worker';

const PREF = 'chromalab.cutoutModel';
const CPU_PREF = 'chromalab.cutoutModel.cpu';
const cpuOnly = () => { try { return localStorage.getItem(CPU_PREF) === '1'; } catch { return false; } };
/** 115 MB on a graphics card (BiRefNet lite), 44 MB on the CPU (ORMBG). */
export const MODEL_SIZE = '44 to 115 MB';

export type ModelChoice = 'on' | 'off' | null;
export function modelChoice(): ModelChoice {
  try { const v = localStorage.getItem(PREF); return v === 'on' || v === 'off' ? v : null; } catch { return null; }
}
export function setModelChoice(v: 'on' | 'off') { try { localStorage.setItem(PREF, v); } catch { /* storage disabled */ } }

// ---------------------------------------------------------------------------
// first-use consent: the UI registers a function that asks the person

let asker: (() => Promise<boolean>) | null = null;
export function registerModelConsent(fn: (() => Promise<boolean>) | null) { asker = fn; }

/** True when the model may be used, asking the first time. */
export async function modelAllowed(): Promise<boolean> {
  const c = modelChoice();
  if (c) return c === 'on';
  if (!asker) return false;
  const yes = await asker();
  setModelChoice(yes ? 'on' : 'off');
  return yes;
}

// ---------------------------------------------------------------------------
// worker

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, { resolve: (m: SoftMask) => void; reject: (e: Error) => void; progress?: Progress }>();
export type Progress = (stage: 'download' | 'load' | 'run', percent: number) => void;

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./segment.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<SegmentReply>) => {
    const m = e.data, job = waiting.get(m.id);
    if (!job) return;
    if (m.kind === 'progress') { job.progress?.(m.stage, m.progress); return; }
    waiting.delete(m.id);
    if (m.kind === 'error') { job.reject(Object.assign(new Error(m.message), { gpu: m.gpu })); return; }
    const data = new Float32Array(m.mask.length);
    for (let i = 0; i < data.length; i++) data[i] = m.mask[i] / 255;
    job.resolve({ data, width: m.width, height: m.height });
  };
  worker.onerror = (e) => {
    for (const job of waiting.values()) job.reject(new Error(e.message || 'The cutout model stopped.'));
    waiting.clear();
    worker?.terminate(); worker = null;
  };
  return worker;
}

/** The model works at 1024 px, so larger images are reduced before they are sent. */
function prepare(img: Img, edge = 1024): Img {
  const k = Math.min(1, edge / Math.max(img.width, img.height));
  if (k >= 1) return { data: new Uint8ClampedArray(img.data), width: img.width, height: img.height };
  const src = new OffscreenCanvas(img.width, img.height);
  src.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const dst = new OffscreenCanvas(w, h), g = dst.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  return { data: g.getImageData(0, 0, w, h).data, width: w, height: h };
}

/**
 * Soft foreground mask (0..1) at the image's size. Transparent pixels in the input
 * are always background, so placed layers cut out correctly.
 */
export async function segmentForeground(img: Img, progress?: Progress): Promise<SoftMask> {
  const small = prepare(img);
  const send = (cpu: boolean) => new Promise<SoftMask>((resolve, reject) => {
    const id = ++seq, data = new Uint8ClampedArray(small.data);
    waiting.set(id, { resolve, reject, progress });
    getWorker().postMessage({ id, data, width: small.width, height: small.height, cpuOnly: cpu }, [data.buffer]);
  });
  let raw: SoftMask;
  try {
    raw = await send(cpuOnly());
  } catch (e) {
    if (!(e as { gpu?: boolean }).gpu) throw e;
    // the graphics card could not run it: use a fresh worker on the CPU and remember that
    try { localStorage.setItem(CPU_PREF, '1'); } catch { /* storage disabled */ }
    worker?.terminate(); worker = null;
    progress?.('load', 0);
    raw = await send(true);
  }
  const mask = resizeMask(raw, img.width, img.height);
  for (let i = 0; i < mask.data.length; i++) if (img.data[i * 4 + 3] < 8) mask.data[i] = 0;
  return mask;
}

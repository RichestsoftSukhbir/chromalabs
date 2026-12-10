// AI clean edges: decontaminates the soft edges of a cut-out layer.

import { boxBlur } from '@/lib/vision';
import { canvasFromPixels, ctx2d, makeCanvas } from './doc';

/**
 * Edge pixels of a cutout are a blend of the subject and the old background
 * (observed = a·subject + (1−a)·background). The background colour is estimated from
 * nearby background pixels and taken out, so hair stops glowing green or blue.
 * Returns new layer pixels, or null when the layer has no mask.
 */
export function decontaminate(canvas: HTMLCanvasElement, lx: number, ly: number, mask: { canvas: HTMLCanvasElement; x: number; y: number }, amount = 1): HTMLCanvasElement {
  const w = canvas.width, h = canvas.height, n = w * h;
  const mc = makeCanvas(w, h);
  ctx2d(mc).drawImage(mask.canvas, mask.x - lx, mask.y - ly);
  const ma = ctx2d(mc).getImageData(0, 0, w, h).data;
  const img = ctx2d(canvas).getImageData(0, 0, w, h), px = img.data;
  const a = new Float32Array(n), wb = new Float32Array(n), wf = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    a[i] = (ma[i * 4 + 3] / 255) * (px[i * 4 + 3] / 255);
    wb[i] = (1 - a[i]) ** 2;
    wf[i] = a[i] ** 4;
  }
  const r = Math.max(4, Math.round(Math.max(w, h) / 160));
  const denB = boxBlur(wb, w, h, r), denF = boxBlur(wf, w, h, r);
  const near = boxBlur(Float32Array.from(a, (v) => 1 - v), w, h, Math.max(2, r >> 1));
  const B: Float32Array[] = [], F: Float32Array[] = [];
  for (let c = 0; c < 3; c++) {
    const nb = new Float32Array(n), nf = new Float32Array(n);
    for (let i = 0; i < n; i++) { const v = px[i * 4 + c]; nb[i] = v * wb[i]; nf[i] = v * wf[i]; }
    B.push(boxBlur(nb, w, h, r)); F.push(boxBlur(nf, w, h, r));
  }
  for (let i = 0; i < n; i++) {
    // only the band where subject and background meet
    if (a[i] < 0.01 || near[i] < 0.01 || denB[i] < 1e-4) continue;
    const t = Math.min(1, Math.max(0, (a[i] - 0.1) / 0.4)), k = amount * Math.min(1, near[i] * 4);
    for (let c = 0; c < 3; c++) {
      const bg = B[c][i] / denB[i];
      const solved = (px[i * 4 + c] - (1 - a[i]) * bg) / Math.max(a[i], 0.15);
      const local = denF[i] > 1e-4 ? F[c][i] / denF[i] : solved;
      const fg = Math.max(0, Math.min(255, local + (solved - local) * t));
      px[i * 4 + c] = px[i * 4 + c] + (fg - px[i * 4 + c]) * k;
    }
  }
  return canvasFromPixels(px, w, h);
}


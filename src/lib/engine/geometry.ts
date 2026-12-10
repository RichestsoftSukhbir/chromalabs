// The same output → source mapping the shader uses (crop, straighten, perspective, distortion,
// flips and quarter turns), plus its numerical inverse, for placing overlays and reading clicks.

import { frameSize, type Recipe } from '@/lib/recipe/recipe';

export type Pt = [number, number];

export function outToSource(uv: Pt, r: Recipe, srcW: number, srcH: number, uncropped = false): Pt {
  const [FW, FH] = frameSize(srcW, srcH, r.crop);
  const c = uncropped ? { x: 0, y: 0, w: 1, h: 1 } : r.crop;
  const fx = c.x + uv[0] * c.w, fy = c.y + uv[1] * c.h;
  let px = (fx - 0.5) * FW, py = (fy - 0.5) * FH;
  const a = ((r.straighten + r.geoRotate) * Math.PI) / 180;
  const cs = Math.cos(a), sn = Math.sin(a);
  [px, py] = [cs * px - sn * py, sn * px + cs * py];
  const scale = r.geoScale / 100;
  px /= scale; py /= scale;
  px -= (r.geoOffsetX / 100) * FW * 0.5;
  py -= (-r.geoOffsetY / 100) * FH * 0.5;
  px *= 1 - (r.geoAspect / 100) * 0.25;
  py *= 1 + (r.geoAspect / 100) * 0.25;
  let nx = px / (FW * 0.5), ny = py / (FH * 0.5);
  nx *= 1 + (r.geoVertical / 100) * 0.3 * ny;
  ny *= 1 + (r.geoHorizontal / 100) * 0.3 * nx;
  const aspect = FW / FH, norm = Math.hypot(aspect, 1);
  const rx = (nx * aspect) / norm, ry = ny / norm;
  const k = 1 + (-r.lensDistortion / 100) * 0.25 * (rx * rx + ry * ry);
  nx *= k; ny *= k;
  let qx = nx * 0.5 + 0.5, qy = ny * 0.5 + 0.5;
  if (r.crop.flipH) qx = 1 - qx;
  if (r.crop.flipV) qy = 1 - qy;
  switch (r.crop.quarter) {
    case 1: return [qy, 1 - qx];
    case 2: return [1 - qx, 1 - qy];
    case 3: return [1 - qy, qx];
    default: return [qx, qy];
  }
}

/** Inverse of outToSource by Newton iteration with a numerical Jacobian. */
export function sourceToOut(src: Pt, r: Recipe, srcW: number, srcH: number, uncropped = false): Pt {
  let u: Pt = [0.5, 0.5];
  // a good start: undo the quarter turn and flips, ignore the rest
  let qx = src[0], qy = src[1];
  switch (r.crop.quarter) {
    case 1: [qx, qy] = [1 - src[1], src[0]]; break;
    case 2: [qx, qy] = [1 - src[0], 1 - src[1]]; break;
    case 3: [qx, qy] = [src[1], 1 - src[0]]; break;
  }
  if (r.crop.flipH) qx = 1 - qx;
  if (r.crop.flipV) qy = 1 - qy;
  const c = uncropped ? { x: 0, y: 0, w: 1, h: 1 } : r.crop;
  u = [(qx - c.x) / c.w, (qy - c.y) / c.h];
  const e = 1e-4;
  for (let i = 0; i < 12; i++) {
    const f = outToSource(u, r, srcW, srcH, uncropped);
    const dx = f[0] - src[0], dy = f[1] - src[1];
    if (Math.abs(dx) + Math.abs(dy) < 1e-7) break;
    const fu = outToSource([u[0] + e, u[1]], r, srcW, srcH, uncropped);
    const fv = outToSource([u[0], u[1] + e], r, srcW, srcH, uncropped);
    const a = (fu[0] - f[0]) / e, b = (fv[0] - f[0]) / e, cc = (fu[1] - f[1]) / e, d = (fv[1] - f[1]) / e;
    const det = a * d - b * cc;
    if (Math.abs(det) < 1e-12) break;
    u = [u[0] - (d * dx - b * dy) / det, u[1] - (-cc * dx + a * dy) / det];
  }
  return u;
}

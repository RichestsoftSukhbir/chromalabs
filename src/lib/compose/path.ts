// Pen paths: anchors with optional bezier handles, traced onto any 2D context.

import type { PenPath } from './ui';

export function tracePath(g: CanvasRenderingContext2D | Path2D, p: PenPath, map: (x: number, y: number) => [number, number] = (x, y) => [x, y]) {
  const pts = p.pts;
  if (!pts.length) return;
  const [sx, sy] = map(pts[0].x, pts[0].y);
  g.moveTo(sx, sy);
  const seg = (a: PenPath['pts'][number], b: PenPath['pts'][number]) => {
    const c1 = a.hout ?? a, c2 = b.hin ?? b;
    const [x1, y1] = map(c1.x, c1.y), [x2, y2] = map(c2.x, c2.y), [x, y] = map(b.x, b.y);
    g.bezierCurveTo(x1, y1, x2, y2, x, y);
  };
  for (let i = 1; i < pts.length; i++) seg(pts[i - 1], pts[i]);
  if (p.closed && pts.length > 2) { seg(pts[pts.length - 1], pts[0]); g.closePath(); }
}

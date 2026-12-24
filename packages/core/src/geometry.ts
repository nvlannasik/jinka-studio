/** All geometry is in millimetres. Machine units exist only in hpgl.ts. */
export type Point = [number, number];
export interface Path {
  pts: Point[];
  closed: boolean;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** SVG order: x' = ax + cy + e, y' = bx + dy + f. */
export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];

export const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function applyMatrix(paths: Path[], [a, b, c, d, e, f]: Matrix): Path[] {
  return paths.map((p) => ({
    closed: p.closed,
    pts: p.pts.map(([x, y]): Point => [a * x + c * y + e, b * x + d * y + f]),
  }));
}

/** Drops invalid and repeated points, and closes loops whose ends (almost) touch. */
export function cleanPaths(paths: Path[]): Path[] {
  return paths
    .map((p) => {
      const pts: Point[] = [];
      for (const q of p.pts) {
        const last = pts.at(-1);
        if (q.every(Number.isFinite) && (!last || dist(last, q) > 1e-4)) pts.push(q);
      }
      let closed = p.closed;
      if (pts.length > 3 && dist(pts[0]!, pts.at(-1)!) < 0.01) {
        pts.pop();
        closed = true;
      }
      return { pts, closed: closed && pts.length > 2 };
    })
    .filter((p) => p.pts.length > 1);
}

export function bounds(paths: Pick<Path, 'pts'>[]): Box {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { pts } of paths)
    for (const [x, y] of pts) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function areaOf(p: Path): number {
  if (!p.closed) return 0;
  let sum = 0;
  p.pts.forEach((a, i) => {
    const b = p.pts[(i + 1) % p.pts.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  });
  return Math.abs(sum / 2);
}

/** Douglas-Peucker: keeps the data stream from being slower than the blade. */
export function simplify(pts: Point[], tolerance: number): Point[] {
  const keep = new Uint8Array(pts.length);
  const stack: [number, number][] = [[0, pts.length - 1]];
  keep[0] = keep[pts.length - 1] = 1;
  for (let range = stack.pop(); range; range = stack.pop()) {
    const [from, to] = range;
    const a = pts[from]!;
    const b = pts[to]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lengthSq = dx * dx + dy * dy;
    let max = tolerance;
    let farthest = -1;
    for (let i = from + 1; i < to; i++) {
      const [x, y] = pts[i]!;
      const t = lengthSq ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / lengthSq)) : 0;
      const d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
      if (d > max) {
        max = d;
        farthest = i;
      }
    }
    if (farthest > 0) {
      keep[farthest] = 1;
      stack.push([from, farthest], [farthest, to]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** `simplify` for a closed line, which has no end points to hold on to. */
export const simplifyLoop = (pts: Point[], tolerance: number): Point[] =>
  simplify([...pts, pts[0]!], tolerance).slice(0, -1);

import { dist, type Path, type Point, simplify } from './geometry';

const SIMPLIFY_MM = 0.02;
const SHARP_TURN = Math.PI / 9; // 20 degrees

/**
 * Turns an outline into the path of the blade holder axis. The tip of a drag knife trails the axis by `offset`,
 * so the axis runs ahead and swings around every sharp corner. `overcut` runs past the start of closed shapes.
 */
export function toolpath(path: Path, offset: number, overcut: number): Point[] {
  if (path.pts.length < 2) return [];
  const outline = path.closed
    ? simplify([...path.pts, path.pts[0]!], SIMPLIFY_MM).slice(0, -1)
    : simplify(path.pts, SIMPLIFY_MM);
  if (outline.length < 2) return [];

  const pts = outline.slice();
  if (path.closed) {
    pts.push(outline[0]!);
    let left = overcut;
    for (let i = 0; left > 1e-9; i = (i + 1) % outline.length) {
      const a = outline[i]!;
      const b = outline[(i + 1) % outline.length]!;
      const length = dist(a, b);
      if (length >= left) {
        pts.push([a[0] + ((b[0] - a[0]) * left) / length, a[1] + ((b[1] - a[1]) * left) / length]);
        break;
      }
      pts.push(b);
      left -= length;
    }
  }
  if (offset <= 0) return pts;

  const ahead = (p: Point, angle: number): Point => [
    p[0] + offset * Math.cos(angle),
    p[1] + offset * Math.sin(angle),
  ];
  const out: Point[] = [];
  let prev: number | null = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    if (dist(a, b) < 1e-6) continue;
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (prev !== null) {
      let turn = angle - prev;
      while (turn > Math.PI) turn -= 2 * Math.PI;
      while (turn < -Math.PI) turn += 2 * Math.PI;
      // A gentle bend on a curve needs one point; a sharp corner gets an arc.
      if (Math.abs(turn) < SHARP_TURN) {
        out[out.length - 1] = ahead(a, prev + turn / 2);
        out.push(ahead(b, angle));
        prev = angle;
        continue;
      }
      const steps = Math.floor(Math.abs(turn) / SHARP_TURN);
      for (let j = 1; j <= steps; j++) out.push(ahead(a, prev + (turn * j) / (steps + 1)));
    }
    out.push(ahead(a, angle), ahead(b, angle));
    prev = angle;
  }
  return out;
}

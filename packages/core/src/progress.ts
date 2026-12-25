import { dist, type Path, type Point } from './geometry';

/**
 * What is cut once the head has made `share` (0 to 1) of its whole way, and where the blade is then. Measured along the
 * outlines, like everything that is shown, so without blade offset and overcut.
 */
export function cutUntil(paths: Path[], share: number): { done: Path[]; at: Point } {
  const start: Point = [0, 0];
  const routes = paths.map(({ pts, closed }) => (closed ? [...pts, pts[0]!] : pts));
  let last = start;
  let left = 0;
  for (const route of routes)
    for (const p of route) {
      left += dist(last, p);
      last = p;
    }
  left = (left + dist(last, start)) * share;

  const done: Path[] = [];
  let at = start;
  /** Moves on, and tells whether the way was long enough to get there. */
  const goTo = (to: Point) => {
    const step = dist(at, to);
    const isThere = step <= left;
    at = isThere ? to : [at[0] + ((to[0] - at[0]) * left) / step, at[1] + ((to[1] - at[1]) * left) / step];
    left -= isThere ? step : left;
    return isThere;
  };
  for (const route of routes) {
    if (!goTo(route[0]!)) return { done, at };
    const pts: Point[] = [at];
    done.push({ closed: false, pts });
    for (const p of route.slice(1)) {
      const isThere = goTo(p);
      pts.push(at);
      if (!isThere) return { done, at };
    }
  }
  goTo(start);
  return { done, at };
}

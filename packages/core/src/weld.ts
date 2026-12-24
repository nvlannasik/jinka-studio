import { FillRule, unionD } from 'clipper2-ts';
import type { Path, Point } from './geometry';

/** Decimals kept in mm: far finer than the machine step of 0.025 mm. */
const PRECISION = 4;

/** Joins overlapping closed shapes into one outline, so the blade does not cut through where they meet. */
export function weld(paths: Path[]): Path[] {
  const closed = paths.filter((p) => p.closed).map((p) => p.pts.map(([x, y]) => ({ x, y })));
  const joined = unionD(closed, FillRule.NonZero, PRECISION).map((path) => ({
    closed: true,
    pts: path.map(({ x, y }): Point => [x, y]),
  }));
  return [...paths.filter((p) => !p.closed), ...joined];
}

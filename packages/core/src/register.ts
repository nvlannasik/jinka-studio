import { applyMatrix, dist, type Matrix, type Point } from './geometry';

/** From the edge of a sheet to the middle of a printed mark. Printers leave about 5 mm blank. */
const MARK_MM = 8;
export const MARK_ARM_MM = 3;
/** A design this far from the edges never lies on a mark. */
export const MARK_MARGIN_MM = 12;

/**
 * Where the marks are printed, in [across, along] mm on the sheet: front right, front left, and back right.
 * `length` is the part of the sheet that the rollers still hold.
 */
export const marksFor = (width: number, length: number): Point[] => [
  [MARK_MM, MARK_MM],
  [width - MARK_MM, MARK_MM],
  [MARK_MM, length - MARK_MM],
];

/**
 * `order`: marks were swapped. `skewed`: the corner between the marks is not square, so one was read wrong. `moved`: a
 * sheet that should lie where it was does not.
 */
export type RegisterProblem = 'order' | 'scale' | 'turned' | 'skewed' | 'moved';
export class RegisterError extends Error {
  constructor(
    readonly code: RegisterProblem,
    /** How far it lies from where it should. */
    readonly mm?: number,
  ) {
    super(code);
  }
}

export interface Registration {
  /** From the sheet to the machine, both in mm. */
  matrix: Matrix;
  /** Size of the print compared to the design. */
  scale: number;
  degrees: number;
}

const MAX_SCALE_ERROR = 0.1;
const MAX_DEGREES = 10;
const MAX_SKEW_DEGREES = 1;

/** Finds how a printed sheet lies in the machine, from where the blade was above its three marks. */
export function register(printed: Point[], measured: Point[]): Registration {
  const [p1, p2, p3] = printed as [Point, Point, Point];
  const [m1, m2, m3] = measured as [Point, Point, Point];
  const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
  const cross = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0];
  const degreesOf = ([x, y]: Point) => (Math.atan2(y, x) * 180) / Math.PI;
  const [p, q] = [minus(p2, p1), minus(p3, p1)];
  const [u, v] = [minus(m2, m1), minus(m3, m1)];

  if (cross(u, v) < 0) throw new RegisterError('order');
  const scales = [dist(m2, m1) / dist(p2, p1), dist(m3, m1) / dist(p3, p1)];
  // Written so that anything that is not a number is refused too.
  if (!scales.every((scale) => Math.abs(scale - 1) <= MAX_SCALE_ERROR)) throw new RegisterError('scale');
  const turns = [degreesOf(u) - degreesOf(p), degreesOf(v) - degreesOf(q)] as [number, number];
  if (!turns.some((turn) => Math.abs(turn) <= MAX_DEGREES)) throw new RegisterError('turned');
  if (!(Math.abs(turns[0] - turns[1]) <= MAX_SKEW_DEGREES)) throw new RegisterError('skewed');

  const det = cross(p, q);
  const a = (u[0] * q[1] - v[0] * p[1]) / det;
  const c = (v[0] * p[0] - u[0] * q[0]) / det;
  const b = (u[1] * q[1] - v[1] * p[1]) / det;
  const d = (v[1] * p[0] - u[1] * q[0]) / det;
  return {
    matrix: [a, b, c, d, m1[0] - a * p1[0] - c * p1[1], m1[1] - b * p1[0] - d * p1[1]],
    scale: Math.sqrt(a * d - b * c),
    degrees: (turns[0] + turns[1]) / 2,
  };
}

/** A pen and a blade in the same holder are not further apart than this. */
export const MAX_TOOL_MM = 5;

/** Where a point of the sheet is in the machine. */
export const placeOn = (sheet: Matrix, point: Point): Point =>
  applyMatrix([{ closed: false, pts: [point] }], sheet)[0]!.pts[0]!;

/**
 * For a sheet that was not moved since its place was known, but now has another tool above it. One mark is enough: it
 * tells how far the tools are apart, and the sheet has not turned.
 */
export function sameSheet(before: Matrix, mark: Point, measured: Point): { matrix: Matrix; moved: number } {
  const [x, y] = placeOn(before, mark);
  const moved = dist([x, y], measured);
  if (!(moved <= MAX_TOOL_MM)) throw new RegisterError('moved', moved);
  const [a, b, c, d, e, f] = before;
  return { matrix: [a, b, c, d, e + measured[0] - x, f + measured[1] - y], moved };
}

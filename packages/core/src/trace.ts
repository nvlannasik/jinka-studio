import { areaPathsD, EndType, FillRule, inflatePathsD, JoinType, unionD } from 'clipper2-ts';
import { type Path, type Point, simplifyLoop } from './geometry';

/** 0 is certainly not the shape, 1 certainly is. */
export interface Field {
  values: Float32Array;
  width: number;
  height: number;
}
/** What in the image is the shape: what is not transparent, what is dark, or what differs from the background. */
export type TraceMode = 'alpha' | 'dark' | 'background';

/** As in the ImageData of a browser: 4 bytes per pixel. */
interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export function imageField({ data, width, height }: Pixels, mode: TraceMode): Field {
  const values = new Float32Array(width * height);
  const background = mode === 'background' ? cornerColor({ data, width, height }) : [];
  for (let i = 0; i < values.length; i++) {
    const [r, g, b] = [data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!];
    const alpha = data[i * 4 + 3]! / 255;
    if (mode === 'alpha') values[i] = alpha;
    else if (mode === 'dark') values[i] = alpha * (1 - (0.299 * r + 0.587 * g + 0.114 * b) / 255);
    else values[i] = alpha * difference([r, g, b], background);
  }
  return { values, width, height };
}

/** 0 for the same color, 1 for black against white. */
const difference = (a: number[], b: number[]) =>
  Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) / Math.hypot(255, 255, 255);

/** The corner that is most like the other corners, so one corner covered by the shape does not matter. */
function cornerColor({ data, width, height }: Pixels): number[] {
  const corners = [0, width - 1, (height - 1) * width, height * width - 1].map((i) => [
    ...data.subarray(i * 4, i * 4 + 3),
  ]);
  const unlike = (color: number[]) => corners.reduce((sum, other) => sum + difference(color, other), 0);
  return corners.sort((a, b) => unlike(a) - unlike(b))[0]!;
}

/** Takes out grain of single pixels, which would become thousands of tiny notches. */
export function smoothField({ values, width, height }: Field): Field {
  let smooth = values;
  for (let round = 0; round < 2; round++) {
    const across = new Float32Array(smooth.length);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const [before, after] = [x ? x - 1 : 0, x < width - 1 ? x + 1 : x];
        across[row + x] = (smooth[row + before]! + 2 * smooth[row + x]! + smooth[row + after]!) / 4;
      }
    }
    smooth = new Float32Array(across.length);
    for (let y = 0; y < height; y++) {
      const [before, row, after] = [y ? y - 1 : 0, y, y < height - 1 ? y + 1 : y].map((r) => r * width);
      for (let x = 0; x < width; x++)
        smooth[row! + x] = (across[before! + x]! + 2 * across[row! + x]! + across[after! + x]!) / 4;
    }
  }
  return { values: smooth, width, height };
}

/** Smaller than this in pixels is noise of the image, never a shape. */
const NOISE_PIXELS = 3;

/**
 * Lines around everything above `threshold`, in pixels, by marching squares. Between two pixels the line lies where the
 * value would reach the threshold, so soft edges give smooth lines. Outer lines and holes run in opposite directions.
 */
export function traceField({ values, width, height }: Field, threshold: number): Path[] {
  // One empty pixel around the image, so every line closes.
  const [w, h] = [width + 2, height + 2];
  const value = (x: number, y: number) =>
    x > 0 && y > 0 && x <= width && y <= height ? values[(y - 1) * width + x - 1]! : 0;

  // A line crosses from edge to edge. Edge 2i goes right from pixel i, edge 2i + 1 goes down from it.
  const next = new Int32Array(w * h * 2).fill(-1);
  const starts: number[] = [];
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const tl = value(x, y) > threshold;
      const tr = value(x + 1, y) > threshold;
      const br = value(x + 1, y + 1) > threshold;
      const bl = value(x, y + 1) > threshold;
      if (tl === tr && tr === br && br === bl) continue;
      const i = y * w + x;
      const [top, right, bottom, left] = [2 * i, 2 * (i + 1) + 1, 2 * (i + w), 2 * i + 1];
      const link = (from: number, to: number) => {
        next[from] = to;
        starts.push(from);
      };
      if (tl === br && tr === bl) {
        // Two opposite corners: the middle tells if they are connected.
        const middle = (value(x, y) + value(x + 1, y) + value(x, y + 1) + value(x + 1, y + 1)) / 4;
        const isJoined = middle > threshold;
        if (tl) {
          link(top, isJoined ? right : left);
          link(bottom, isJoined ? left : right);
        } else {
          link(right, isJoined ? bottom : top);
          link(left, isJoined ? top : bottom);
        }
        continue;
      }
      // Clockwise around the square, the line starts where the shape is left and ends where it is entered.
      const from = tl && !tr ? top : tr && !br ? right : br && !bl ? bottom : left;
      const to = !tl && tr ? top : !tr && br ? right : !br && bl ? bottom : left;
      link(from, to);
    }
  }

  const pointOn = (edge: number): Point => {
    const i = edge >> 1;
    const [x, y] = [i % w, Math.floor(i / w)];
    const isDown = edge & 1;
    const a = value(x, y);
    const b = isDown ? value(x, y + 1) : value(x + 1, y);
    const t = (threshold - a) / (b - a);
    return isDown ? [x - 1, y - 1 + t] : [x - 1 + t, y - 1];
  };
  const paths: Path[] = [];
  for (const start of starts) {
    const pts: Point[] = [];
    for (let edge = start; next[edge]! >= 0; ) {
      pts.push(pointOn(edge));
      const to = next[edge]!;
      next[edge] = -1;
      edge = to;
    }
    if (pts.length > 2 && Math.abs(signedArea(pts)) >= NOISE_PIXELS) paths.push({ closed: true, pts });
  }
  return paths;
}

export interface TraceOptions {
  /** Size of one pixel in mm. */
  scale: number;
  /** From the shape to the cut line, in mm. */
  distance: number;
  /** Shapes and holes smaller than a square of this size, in mm, are left out. */
  speck: number;
  fillHoles: boolean;
}

/** Decimals kept in mm. */
const PRECISION = 4;
const TOLERANCE_MM = 0.02;
/** Making an outline gets very slow with more points than this. Notches that small vanish in it anyway. */
const MAX_OUTLINE_POINTS = 8000;

/** Turns traced lines into lines to cut, in mm. */
export function finishTrace(traced: Path[], o: TraceOptions): Path[] {
  type Loop = { x: number; y: number }[];
  const isHole = (loop: Loop) => areaPathsD([loop]) < 0;
  const withoutHoles = (loops: Loop[]) => (o.fillHoles ? loops.filter((loop) => !isHole(loop)) : loops);

  const kept = traced.filter(({ pts }) => Math.abs(signedArea(pts)) * o.scale ** 2 >= o.speck ** 2);
  const simplified = (tolerance: number) =>
    kept.map(({ pts }) => simplifyLoop(pts, tolerance / o.scale)).filter((pts) => pts.length > 2);
  let tolerance = TOLERANCE_MM / 2;
  let lines = simplified(tolerance);
  if (o.distance > 0)
    while (lines.reduce((sum, pts) => sum + pts.length, 0) > MAX_OUTLINE_POINTS && tolerance < o.distance) {
      tolerance *= 2;
      lines = simplified(tolerance);
    }
  const shapes = lines.map((pts) => pts.map(([x, y]) => ({ x: x * o.scale, y: y * o.scale })));
  let loops = unionD(withoutHoles(shapes), FillRule.NonZero, PRECISION);
  if (o.distance > 0)
    loops = inflatePathsD(loops, o.distance, JoinType.Round, EndType.Polygon, 2, PRECISION, TOLERANCE_MM / 4);

  return withoutHoles(loops)
    .map((loop) => ({
      closed: true,
      pts: simplifyLoop(
        loop.map(({ x, y }): Point => [x, y]),
        TOLERANCE_MM / 2,
      ),
    }))
    .filter(({ pts }) => pts.length > 2);
}

/** One line around shapes that `weld` has joined, at a distance. Holes are left out. */
export const outlineAround = (paths: Path[], distance: number): Path[] =>
  finishTrace(paths, { scale: 1, speck: 0, fillHoles: true, distance });

/** The outer edge of a drawing whose lines may go either way, at a distance. Open lines need one to have an edge. */
export function silhouette(paths: Path[], distance: number): Path[] {
  const closed = paths
    .filter((p) => p.closed)
    .map((p) => (signedArea(p.pts) < 0 ? { ...p, pts: p.pts.toReversed() } : p));
  const lines = paths.filter((p) => !p.closed).map(({ pts }) => pts.map(([x, y]) => ({ x, y })));
  const around =
    distance > 0
      ? inflatePathsD(lines, distance, JoinType.Round, EndType.Round, 2, PRECISION, TOLERANCE_MM / 4)
      : [];
  const outlines = around.map((loop) => ({ closed: true, pts: loop.map(({ x, y }): Point => [x, y]) }));
  const edge = outlineAround(closed, distance);
  return outlines.length ? outlineAround([...edge, ...outlines], 0) : edge;
}

/** Positive for outer lines, negative for holes. */
function signedArea(pts: Point[]): number {
  let sum = 0;
  pts.forEach(([x, y], i) => {
    const [nx, ny] = pts[(i + 1) % pts.length]!;
    sum += x * ny - nx * y;
  });
  return sum / 2;
}

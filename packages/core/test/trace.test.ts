import { describe, expect, test } from 'vitest';
import {
  areaOf,
  bounds,
  finishTrace,
  imageField,
  type Path,
  smoothField,
  type TraceOptions,
  traceField,
} from '../src';

/** Draws with soft edges, like a real image. */
function field(size: number, distance: (x: number, y: number) => number) {
  const values = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) values[y * size + x] = Math.min(1, Math.max(0, 0.5 - distance(x, y)));
  return { values, width: size, height: size };
}
const disc = (cx: number, cy: number, r: number) => (x: number, y: number) => Math.hypot(x - cx, y - cy) - r;
const areas = (paths: Path[]) => paths.map((p) => areaOf(p)).sort((a, b) => a - b);
const plain: TraceOptions = { scale: 0.1, distance: 0, speck: 0, fillHoles: false };
/** Largest distance of any point to the circle. */
const roughness = (path: Path, cx: number, cy: number, r: number) =>
  Math.max(...path.pts.map(([x, y]) => Math.abs(Math.hypot(x - cx, y - cy) - r)));

describe('tracing', () => {
  test('a disc becomes one closed, smooth line in the right place', () => {
    const [path, ...rest] = traceField(field(200, disc(100, 90, 60)), 0.5);
    expect(rest).toEqual([]);
    expect(path!.closed).toBe(true);
    expect(roughness(path!, 100, 90, 60)).toBeLessThan(0.1);
  });
  test('a shape that runs off the image is closed along its edge', () => {
    const paths = traceField(
      field(50, () => -1),
      0.5,
    );
    expect(paths).toHaveLength(1);
    expect(bounds(paths)).toEqual({ x: -0.5, y: -0.5, w: 50, h: 50 });
  });
  test('shapes that touch at a corner stay complete lines', () => {
    const board = field(8, (x, y) => (((x >> 1) + (y >> 1)) % 2 ? 1 : -1));
    const paths = traceField(board, 0.5);
    expect(paths.reduce((sum, p) => sum + areaOf(p), 0)).toBeGreaterThan(20);
    for (const { pts } of paths)
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length]!;
        expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(1.5);
      });
  });
  test('nothing in the image gives nothing', () => {
    expect(
      traceField(
        field(20, () => 1),
        0.5,
      ),
    ).toEqual([]);
  });
});

describe('from traced lines to cut lines', () => {
  const ring = field(200, (x, y) => Math.max(disc(100, 100, 80)(x, y), -disc(100, 100, 30)(x, y)));
  const traced = traceField(ring, 0.5);
  test('holes are kept, or filled', () => {
    const [hole, outer] = areas(finishTrace(traced, plain));
    expect(hole).toBeCloseTo(Math.PI * 3 ** 2, 0);
    expect(outer).toBeCloseTo(Math.PI * 8 ** 2, 0);
    expect(finishTrace(traced, { ...plain, fillHoles: true })).toHaveLength(1);
  });
  test('an outline lies at its distance in mm, outside the shape and inside holes', () => {
    const [hole, outer] = finishTrace(traced, { ...plain, distance: 2 }).sort(
      (a, b) => areaOf(a) - areaOf(b),
    );
    expect(roughness(outer!, 10, 10, 10)).toBeLessThan(0.04);
    expect(roughness(hole!, 10, 10, 1)).toBeLessThan(0.04);
  });
  test('the distance does not grow with the image', () => {
    const [outer] = finishTrace(traced, { ...plain, scale: 0.5, distance: 2, fillHoles: true });
    expect(roughness(outer!, 50, 50, 42)).toBeLessThan(0.04);
  });
  test('outlines of nearby shapes become one, without a hole between them when holes are filled', () => {
    const two = traceField(
      field(200, (x, y) => Math.min(disc(60, 100, 30)(x, y), disc(140, 100, 30)(x, y))),
      0.5,
    );
    expect(finishTrace(two, plain)).toHaveLength(2);
    expect(finishTrace(two, { ...plain, distance: 2 })).toHaveLength(1);
    // Six discs in a circle enclose an empty middle.
    const around = Array.from({ length: 6 }, (_, i) =>
      disc(100 + 50 * Math.cos((i * Math.PI) / 3), 100 + 50 * Math.sin((i * Math.PI) / 3), 20),
    );
    const wreath = traceField(
      field(200, (x, y) => Math.min(...around.map((d) => d(x, y)))),
      0.5,
    );
    expect(finishTrace(wreath, { ...plain, distance: 1 })).toHaveLength(2);
    expect(finishTrace(wreath, { ...plain, distance: 1, fillHoles: true })).toHaveLength(1);
  });
  test('specks and pinholes disappear', () => {
    const dirty = traceField(
      field(200, (x, y) =>
        Math.min(Math.max(disc(100, 100, 60)(x, y), -disc(100, 100, 3)(x, y)), disc(15, 15, 3)(x, y)),
      ),
      0.5,
    );
    expect(finishTrace(dirty, plain)).toHaveLength(3);
    expect(finishTrace(dirty, { ...plain, speck: 1 })).toHaveLength(1);
  });
  test('lines have no more points than they need', () => {
    expect(finishTrace(traced, { ...plain, fillHoles: true })[0]!.pts.length).toBeLessThan(100);
  });
});

describe('what counts as the shape', () => {
  const pixels = (...colors: [number, number, number, number][]) => ({
    data: Uint8ClampedArray.from(colors.flat()),
    width: colors.length,
    height: 1,
  });
  const values = (image: ReturnType<typeof pixels>, mode: Parameters<typeof imageField>[1]) =>
    [...imageField(image, mode).values].map((v) => Math.round(v * 100) / 100);
  test('transparency', () => {
    expect(values(pixels([255, 255, 255, 255], [0, 0, 0, 0], [9, 9, 9, 51]), 'alpha')).toEqual([1, 0, 0.2]);
  });
  test('dark areas; transparent counts as white paper', () => {
    expect(values(pixels([0, 0, 0, 255], [255, 255, 255, 255], [0, 0, 0, 0]), 'dark')).toEqual([1, 0, 0]);
  });
  test('anything but the background, which is found in the corners', () => {
    const green = [0, 200, 0, 255] as [number, number, number, number];
    const found = values(pixels(green, [255, 255, 255, 255], [0, 200, 0, 255], green), 'background');
    expect(found[0]).toBe(0);
    expect(found[2]).toBe(0);
    expect(found[1]).toBeGreaterThan(0.5);
  });
});

test('grain is smoothed away without moving the line', () => {
  const grainy = field(200, (x, y) => disc(100, 90, 60)(x, y) + 1.2 * Math.sin(x * 12.99 + y * 78.23));
  const smooth = traceField(smoothField(grainy), 0.5);
  expect(smooth).toHaveLength(1);
  expect(roughness(smooth[0]!, 100, 90, 60)).toBeLessThan(1);
  const full = traceField(smoothField(field(50, () => -1)), 0.5);
  expect(bounds(full)).toEqual({ x: -0.5, y: -0.5, w: 50, h: 50 });
});

test('even a noisy photo of full size gets its outline in reasonable time', () => {
  const noise = (x: number, y: number) => Math.sin(x * 12.99 + y * 78.23) * Math.sin(x * y);
  const photo = field(1200, (x, y) => Math.sin(x / 40) * Math.cos(y / 50) + noise(x, y));
  const started = performance.now();
  const paths = finishTrace(traceField(smoothField(photo), 0.5), { ...plain, speck: 1, distance: 2 });
  expect(performance.now() - started).toBeLessThan(4000);
  expect(paths.length).toBeGreaterThan(0);
});

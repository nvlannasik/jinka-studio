import { describe, expect, test } from 'vitest';
import {
  applyMatrix,
  bounds,
  buildJob,
  copyPlaces,
  type JobOptions,
  type LayoutItem,
  layout,
  MARK_MARGIN_MM,
  type Matrix,
  marksFor,
  type Point,
  RegisterError,
  register,
  sameSheet,
  toPlt,
} from '../src';

const marks = marksFor(210, 277);
const through = ([a, b, c, d, e, f]: Matrix, [x, y]: Point): Point => [a * x + c * y + e, b * x + d * y + f];
/** A sheet that lies turned and moved in the machine, and was printed a little too small. */
const lying = (degrees: number, scale = 1, move: Point = [40, 25]): Matrix => {
  const [c, s] = [Math.cos((degrees * Math.PI) / 180) * scale, Math.sin((degrees * Math.PI) / 180) * scale];
  return [c, s, -s, c, ...move];
};
const measure = (m: Matrix) => marks.map((mark) => through(m, mark));
const codeOf = (measured: Point[]) => {
  try {
    register(marks, measured);
  } catch (e) {
    return e instanceof RegisterError ? e.code : e;
  }
};

test('the marks lie in the margin, on the part of the sheet that is held', () => {
  expect(marks).toHaveLength(3);
  for (const [x, y] of marks) {
    expect(Math.min(x, 210 - x)).toBeLessThan(MARK_MARGIN_MM);
    expect(Math.min(y, 277 - y)).toBeLessThan(MARK_MARGIN_MM);
    expect(Math.min(x, y, 210 - x, 277 - y)).toBeGreaterThan(5);
  }
});

describe('finding a printed sheet', () => {
  test.each([
    [0, 1],
    [3, 0.97],
    [-8, 1.02],
  ])('turned by %d degrees and printed at scale %d', (degrees, scale) => {
    const sheet = lying(degrees, scale);
    const found = register(marks, measure(sheet));
    for (const p of [
      [0, 0],
      [105, 140],
      [200, 270],
    ] as Point[]) {
      const [x, y] = through(found.matrix, p);
      const [ex, ey] = through(sheet, p);
      expect(Math.hypot(x - ex, y - ey)).toBeLessThan(1e-6);
    }
    expect(found.degrees).toBeCloseTo(degrees, 6);
    expect(found.scale).toBeCloseTo(scale, 6);
  });
  test('reading errors of 0.1 mm stay far below 1 mm on the whole sheet', () => {
    const sheet = lying(2);
    const off: Point[] = [
      [0.1, -0.1],
      [-0.1, 0.1],
      [0.1, 0.1],
    ];
    const measured = measure(sheet).map(([x, y], i): Point => [x + off[i]![0], y + off[i]![1]]);
    const { matrix } = register(marks, measured);
    for (const p of [
      [0, 0],
      [210, 0],
      [0, 297],
      [210, 297],
    ] as Point[]) {
      const [x, y] = through(matrix, p);
      const [ex, ey] = through(sheet, p);
      expect(Math.hypot(x - ex, y - ey)).toBeLessThan(0.6);
    }
  });
  test('refuses what cannot be a printed sheet', () => {
    const [a, b, c] = measure(lying(0)) as [Point, Point, Point];
    expect(codeOf([b, a, c])).toBe('order');
    expect(codeOf([a, a, a])).toBe('scale');
    expect(codeOf(measure(lying(0, 0.85)))).toBe('scale');
    expect(codeOf(measure(lying(0, 1.15)))).toBe('scale');
    expect(codeOf(measure(lying(12)))).toBe('turned');
    // One mark read 30 mm too far to the side: the corner is no longer square.
    expect(codeOf([a, b, [c[0] + 30, c[1]]])).toBe('skewed');
  });
});

const square: LayoutItem = {
  paths: [
    {
      closed: true,
      pts: [
        [0, 0],
        [30, 0],
        [30, 20],
        [0, 20],
      ],
    },
  ],
  width: 30,
  height: 20,
  rotate: 0,
  across: 40,
  along: 60,
};
const options: JobOptions = {
  mirror: false,
  copies: 1,
  gap: 3,
  margin: 12,
  offset: 0,
  overcut: 0,
  origin: [0, 0],
  machine: { unitX: 40, unitY: 40, feedAxis: 'x', language: 'hpgl', init: 'IN;', areaWidth: 595 },
  sheet: { width: 210, length: 297 },
};
const cutPoints = (o: JobOptions) =>
  [...toPlt(buildJob([square], o).commands).matchAll(/P[UD](\d+),(\d+);/g)].map(
    (m): Point => [Number(m[2]) / 40, Number(m[1]) / 40],
  );

describe('cutting a printed sheet', () => {
  const { matrix } = register(marks, measure(lying(3)));
  test('every corner is cut where it was printed', () => {
    const [outline] = layout([square], options, 210);
    const [printed] = applyMatrix([outline!], matrix);
    const cut = cutPoints({ ...options, sheet: { ...options.sheet!, matrix } });
    for (const p of printed!.pts)
      expect(Math.min(...cut.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])))).toBeLessThan(0.02);
  });
  test('the start of the cut only decides where the head waits', () => {
    const sheet = { ...options.sheet!, matrix };
    const here = cutPoints({ ...options, sheet });
    const there = cutPoints({ ...options, sheet, origin: [30, 20] });
    expect(there.slice(1, -1)).toEqual(here.slice(1, -1));
    expect(there[0]).toEqual([30, 20]);
    expect(there.at(-1)).toEqual([30, 20]);
  });
  test('the frame goes around the printed design', () => {
    const job = buildJob([square], { ...options, sheet: { ...options.sheet!, matrix }, origin: [30, 20] });
    const printed = bounds(applyMatrix(job.paths, matrix));
    const frame = bounds([{ closed: true, pts: job.frame }]);
    expect(frame.x + 30).toBeCloseTo(printed.x, 6);
    expect(frame.y + 20).toBeCloseTo(printed.y, 6);
  });
  test('copies lie the same, however far the start of the cut has moved', () => {
    const paths = (origin: Point) => buildJob([square], { ...options, copies: 7, origin }).paths;
    expect(paths([450, 0])).toEqual(paths([0, 0]));
  });
  test('nothing is cut beside the sheet or out of reach', () => {
    const sheet = { ...options.sheet!, matrix };
    const code = (o: Partial<JobOptions>, item = square) =>
      buildJob([item], { ...options, sheet, ...o }).problem?.code;
    expect(code({})).toBeUndefined();
    expect(code({}, { ...square, across: 180 })).toBe('beyond-width');
    expect(code({}, { ...square, along: 280 })).toBe('beyond-length');
    expect(code({ machine: { ...options.machine, areaWidth: 90 } })).toBe('beyond-width');
    const far = { ...sheet, matrix: lying(0, 1, [-70, 0]) };
    expect(code({ sheet: far })).toBe('before-origin');
  });
});

test('places of the copies, for printing the images as often as they are cut', () => {
  const o = { ...options, copies: 5 };
  const places = copyPlaces([square], o, 210);
  const [first, ...rest] = layout([square], o, 210).map((p) => bounds([p]));
  expect(places[0]).toEqual([0, 0]);
  rest.forEach((box, i) => {
    expect(box.x - first!.x).toBeCloseTo(places[i + 1]![0], 9);
    expect(box.y - first!.y).toBeCloseTo(places[i + 1]![1], 9);
  });
});

describe('a sheet that was not moved since its place was known', () => {
  const before = lying(3);
  test('needs one mark, which tells how far another tool is off', () => {
    const [x, y] = through(before, marks[0]!);
    const found = sameSheet(before, marks[0]!, [x + 0.6, y - 0.8]);
    expect(found.moved).toBeCloseTo(1);
    for (const p of [
      [0, 0],
      [200, 270],
    ] as Point[]) {
      const [ax, ay] = through(before, p);
      const [bx, by] = through(found.matrix, p);
      expect([bx - ax, by - ay].map((n) => n.toFixed(6))).toEqual(['0.600000', '-0.800000']);
    }
  });
  test('is refused when the mark lies further away than two tools can differ', () => {
    const [x, y] = through(before, marks[0]!);
    expect(() => sameSheet(before, marks[0]!, [x - 8, y - 8])).toThrow(RegisterError);
    expect(() => sameSheet(before, marks[0]!, [Number.NaN, y])).toThrow(RegisterError);
  });
});

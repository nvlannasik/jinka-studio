import { describe, expect, test } from 'vitest';
import { areaOf, bounds, outlineAround, type Path, type Point, shapePaths, silhouette } from '../src';

const pointsOf = (paths: Path[]) => paths[0]!.pts;

test('a box has four corners and exactly its size', () => {
  const box = shapePaths({ kind: 'box', radius: 0 }, 80, 50);
  expect(box).toHaveLength(1);
  expect(box[0]!.closed).toBe(true);
  expect(pointsOf(box)).toHaveLength(4);
  expect(bounds(box)).toEqual({ x: 0, y: 0, w: 80, h: 50 });
});
test('round corners follow a circle', () => {
  const box = shapePaths({ kind: 'box', radius: 10 }, 80, 50);
  const near = pointsOf(box).filter(([x, y]) => x < 10 && y < 10);
  expect(near.length).toBeGreaterThan(8);
  for (const [x, y] of near) expect(Math.hypot(x - 10, y - 10)).toBeCloseTo(10, 2);
  expect(Math.abs(areaOf(box[0]!))).toBeCloseTo(80 * 50 - (4 - Math.PI) * 100, 0);
});
test('the radius cannot be larger than half the shortest side', () => {
  const pill = shapePaths({ kind: 'box', radius: 999 }, 80, 50);
  const same = shapePaths({ kind: 'box', radius: 25 }, 80, 50);
  expect(pill).toEqual(same);
  expect(bounds(pill)).toEqual({ x: 0, y: 0, w: 80, h: 50 });
});
test('an ellipse touches all sides, and no point is given twice', () => {
  const oval = shapePaths({ kind: 'ellipse', radius: 0 }, 60, 30);
  const b = bounds(oval);
  expect([b.x, b.y, b.w, b.h].map((n) => Math.round(n * 1e6) / 1e6)).toEqual([0, 0, 60, 30]);
  const pts = pointsOf(oval);
  for (const [x, y] of pts) expect(((x - 30) / 30) ** 2 + ((y - 15) / 15) ** 2).toBeCloseTo(1, 3);
  const isSame = (a: Point, c: Point) => Math.hypot(a[0] - c[0], a[1] - c[1]) < 1e-6;
  expect(pts.some((p, i) => isSame(p, pts[(i + 1) % pts.length]!))).toBe(false);
});

test('an outline goes around everything, without holes, and joins what is close', () => {
  const ring = [
    ...shapePaths({ kind: 'ellipse', radius: 0 }, 20, 20),
    // The other way around: a hole.
    ...shapePaths({ kind: 'ellipse', radius: 0 }, 8, 8).map((p) => ({
      ...p,
      pts: p.pts.map(([x, y]): Point => [x + 6, y + 6]).reverse(),
    })),
  ];
  const beside = ring.map((p) => ({ ...p, pts: p.pts.map(([x, y]): Point => [x + 23, y]) }));
  const outline = outlineAround([...ring, ...beside], 2);
  expect(outline).toHaveLength(1);
  const { x, y, w, h } = bounds(outline);
  expect(x).toBeCloseTo(-2, 1);
  expect(y).toBeCloseTo(-2, 1);
  expect(w).toBeCloseTo(47, 1);
  expect(h).toBeCloseTo(24, 1);
});

describe('the outer edge of a drawing', () => {
  const box = (x: number, y: number, size: number, isReversed = false): Path => {
    const pts: Point[] = [
      [x, y],
      [x + size, y],
      [x + size, y + size],
      [x, y + size],
    ];
    return { closed: true, pts: isReversed ? pts.reverse() : pts };
  };
  test('leaves out what lies inside, whichever way the lines go', () => {
    for (const [a, b] of [
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ]) {
      const outline = silhouette([box(0, 0, 40, a), box(10, 10, 10, b)], 0);
      expect(outline).toHaveLength(1);
      expect(bounds(outline)).toEqual({ x: 0, y: 0, w: 40, h: 40 });
    }
  });
  test('joins parts that overlap, and keeps separate parts apart', () => {
    expect(silhouette([box(0, 0, 20), box(10, 10, 20, true)], 0)).toHaveLength(1);
    expect(silhouette([box(0, 0, 20), box(30, 0, 20)], 0)).toHaveLength(2);
    expect(silhouette([box(0, 0, 20), box(30, 0, 20)], 6)).toHaveLength(1);
  });
  test('goes around open lines too, when there is a distance', () => {
    const line: Path = {
      closed: false,
      pts: [
        [0, 0],
        [30, 0],
      ],
    };
    const { x, y, w, h } = bounds(silhouette([line], 2));
    expect([x, y, w, h].map(Math.round)).toEqual([-2, -2, 34, 4]);
    expect(silhouette([line], 0)).toEqual([]);
  });
});

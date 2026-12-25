import { expect, test } from 'vitest';
import { areaOf, bounds, type Path, weld } from '../src';

/** Clockwise on screen when `hole` is false, the other way around for a hole, as in fonts. */
const square = (x: number, y: number, size: number, hole = false): Path => {
  const pts: [number, number][] = [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
  return { closed: true, pts: hole ? pts.reverse() : pts };
};
const areas = (paths: Path[]) => paths.map((p) => Math.round(areaOf(p) * 100) / 100).sort((a, b) => a - b);

test('overlapping shapes become one outline', () => {
  const out = weld([square(0, 0, 10), square(5, 5, 10)]);
  expect(areas(out)).toEqual([175]);
  expect(out[0]!.closed).toBe(true);
  expect(bounds(out)).toEqual({ x: 0, y: 0, w: 15, h: 15 });
});

test('separate shapes and holes stay', () => {
  expect(areas(weld([square(0, 0, 10), square(2, 2, 4, true), square(20, 0, 3)]))).toEqual([9, 16, 100]);
});

test('a hole covered by another shape is filled', () => {
  const ring = [square(0, 0, 10), square(4, 4, 2, true)];
  expect(areas(weld([...ring, square(3, 3, 4)]))).toEqual([100]);
});

test('curves keep their precision', () => {
  const circle: Path = {
    closed: true,
    pts: Array.from({ length: 360 }, (_, i) => [Math.cos(i / 57.29578) * 10, Math.sin(i / 57.29578) * 10]),
  };
  expect(areaOf(weld([circle])[0]!)).toBeCloseTo(areaOf(circle), 2);
});

test('open lines are left alone', () => {
  const line: Path = {
    closed: false,
    pts: [
      [0, 0],
      [30, 30],
    ],
  };
  expect(weld([line, square(0, 0, 10)])).toContainEqual(line);
});

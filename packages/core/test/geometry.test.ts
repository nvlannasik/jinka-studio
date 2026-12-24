import { expect, test } from 'vitest';
import { applyMatrix, bounds, cleanPaths, parsePath, shapeToPath } from '../src';
import { v1 } from './v1';

test.each([
  ['relative lines', 'm10 10h20v20h-20z l5 5'],
  ['implicit lineto after moveto', 'M0 0 10 0 10 10'],
  ['cubic and smooth cubic', 'M0 0C10 0 10 10 0 10S-0 10 0 0'],
  ['quadratic and smooth quadratic', 'M0 0Q5 10 10 0T20 0t10 5'],
  ['packed arc flags', 'M35 5a2 2 0 01-2 2 2 2 0 11 2-2z'],
  ['arc radii too small', 'M0 0A1 1 30 1 0 50 20'],
  ['exponents and tight decimals', 'M1e1.5.5L-3-4'],
  ['broken tail', 'M0 0L10 10 5'],
])('parsePath matches v1: %s', (_name, d) => {
  expect(parsePath(d, 0.02)).toEqual(v1.parsePath(d, 0.02));
});

test('shapeToPath closes polygons but not polylines', () => {
  const points: [number, number][] = [
    [0, 0],
    [10, 0],
    [10, 5],
  ];
  expect(shapeToPath({ type: 'polygon', points })).toBe('M0 0L10 0L10 5Z');
  expect(shapeToPath({ type: 'polyline', points })).toBe('M0 0L10 0L10 5');
});

test('shapeToPath ignores shapes without size', () => {
  expect(shapeToPath({ type: 'rect', x: 0, y: 0, width: 0, height: 5, rx: 0, ry: 0 })).toBe('');
  expect(shapeToPath({ type: 'ellipse', cx: 0, cy: 0, rx: 0, ry: 3 })).toBe('');
});

test('shapeToPath limits corner radius to half the side', () => {
  const [path] = parsePath(
    shapeToPath({ type: 'rect', x: 0, y: 0, width: 10, height: 4, rx: 50, ry: 50 }),
    0.02,
  );
  expect(bounds([path!])).toMatchObject({ x: 0, y: 0, w: 10, h: 4 });
});

test('applyMatrix uses SVG matrix order', () => {
  expect(applyMatrix([{ pts: [[1, 2]], closed: false }], [2, 3, 4, 5, 6, 7])).toEqual([
    { pts: [[2 + 8 + 6, 3 + 10 + 7]], closed: false },
  ]);
});

test('cleanPaths matches v1 on duplicates, NaN, and nearly closed loops', () => {
  const paths = [
    {
      pts: [
        [0, 0],
        [0, 0],
        [5, 0],
        [Number.NaN, 1],
        [5, 5],
        [0, 0.001],
      ] as [number, number][],
      closed: false,
    },
    {
      pts: [
        [1, 1],
        [1, 1],
      ] as [number, number][],
      closed: true,
    },
  ];
  expect(cleanPaths(paths)).toEqual(v1.clean(paths));
});

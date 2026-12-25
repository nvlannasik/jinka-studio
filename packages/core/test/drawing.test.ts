import { expect, test } from 'vitest';
import {
  dash,
  dist,
  EncodeError,
  encodeDrawing,
  type JobOptions,
  type Matrix,
  type Path,
  type Point,
  penDrawing,
  toPlt,
} from '../src';

const lengthOf = (line: Point[]) => line.slice(1).reduce((sum, q, i) => sum + dist(line[i]!, q), 0);
const square: Path = {
  closed: true,
  pts: [
    [20, 20],
    [60, 20],
    [60, 60],
    [20, 60],
  ],
};

test('a line is drawn in even dashes that go around corners', () => {
  const dashes = dash([
    [0, 0],
    [7, 0],
    [7, 13],
  ]);
  expect(dashes).toHaveLength(4);
  for (const line of dashes) expect(lengthOf(line)).toBeCloseTo(3);
  expect(dashes[0]).toEqual([
    [0, 0],
    [3, 0],
  ]);
  // From 5 to 8 mm along the line, past the corner at 7 mm.
  expect(dashes[1]).toEqual([
    [5, 0],
    [7, 0],
    [7, 1],
  ]);
});

test('something very small still gets a dash, and nothing gets none', () => {
  expect(
    dash([
      [0, 0],
      [1, 0],
    ]),
  ).toHaveLength(1);
  expect(dash([[0, 0]])).toEqual([]);
  expect(
    dash([
      [2, 2],
      [2, 2],
    ]),
  ).toEqual([]);
});

test('marks and art are whole lines, and only the cut lines are dashed', () => {
  const lines = penDrawing([[8, 8]], [{ closed: false, pts: square.pts.slice(0, 2) }], [square]);
  expect(lines.slice(0, 3)).toEqual([
    [
      [5, 8],
      [11, 8],
    ],
    [
      [8, 5],
      [8, 11],
    ],
    square.pts.slice(0, 2),
  ]);
  const dashes = lines.slice(3);
  expect(dashes).toHaveLength(32);
  expect(dashes.reduce((sum, line) => sum + lengthOf(line), 0)).toBeCloseTo(160 * 0.6);
});

test('a used sheet is drawn on where it lies, and nothing is drawn beside it', () => {
  const options = (matrix?: Matrix): JobOptions => ({
    mirror: false,
    copies: 1,
    gap: 0,
    margin: 0,
    offset: 0.25,
    overcut: 1,
    origin: [30, 10],
    machine: { unitX: 10, unitY: 10, feedAxis: 'x', language: 'hpgl', init: 'IN;', areaWidth: 595 },
    sheet: { width: 100, length: 100, matrix },
  });
  const line = (...pts: Point[]): Path => ({ closed: false, pts });
  const art = [line([20, 20], [60, 20])];
  // From the origin, as long as nobody knows better.
  expect(toPlt(encodeDrawing([], art, [], options()))).toBe('IN;PU100,300;PU300,500;PD300,900;PU;PU100,300;');
  expect(toPlt(encodeDrawing([], art, [], options([1, 0, 0, 1, 40, 25])))).toContain('PU450,600;PD450,1000;');
  for (const beside of [line([20, 20], [101, 20]), line([20, 20], [20, 101]), line([-1, 20], [20, 20])])
    expect(() => encodeDrawing([], [beside], [], options([1, 0, 0, 1, 40, 25]))).toThrow(EncodeError);
});

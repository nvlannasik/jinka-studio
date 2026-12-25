import { expect, test } from 'vitest';
import { dash, dist, type Path, type Point, penDrawing } from '../src';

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

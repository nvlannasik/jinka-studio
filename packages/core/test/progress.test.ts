import { describe, expect, test } from 'vitest';
import { cutUntil, encode, liftBlade, type Machine, type Path } from '../src';

const box: Path = {
  closed: true,
  pts: [
    [10, 0],
    [20, 0],
    [20, 10],
    [10, 10],
  ],
};
const line: Path = {
  closed: false,
  pts: [
    [10, 20],
    [40, 20],
  ],
};

describe('how far a cut has come', () => {
  // 10 mm to the box, 40 mm around it.
  const all = 10 + 40 + 10;
  const paths = [box];

  test('nothing is cut on the way to the first shape', () => {
    expect(cutUntil(paths, 5 / all)).toEqual({ done: [], at: [5, 0] });
  });
  test('a shape is cut from its first point on', () => {
    expect(cutUntil(paths, 25 / all)).toEqual({
      done: [
        {
          closed: false,
          pts: [
            [10, 0],
            [20, 0],
            [20, 5],
          ],
        },
      ],
      at: [20, 5],
    });
  });
  test('the last side of a closed shape counts, and so does the way back', () => {
    const { done, at } = cutUntil(paths, 55 / all);
    expect(done).toEqual([{ closed: false, pts: [...box.pts, [10, 0]] }]);
    expect(at[0]).toBeCloseTo(5);
    expect(cutUntil(paths, 1).at).toEqual([0, 0]);
  });
  test('the next shape is not begun before the blade is there', () => {
    const way = 10 + 40 + 20 + 30 + Math.hypot(40, 20);
    expect(cutUntil([box, line], 60 / way).done).toHaveLength(1);
    expect(cutUntil([box, line], 80 / way).done[1]!.pts[1]![0]).toBeCloseTo(20);
  });
  test('a design without lines stays at the start', () => {
    expect(cutUntil([], 0.5)).toEqual({ done: [], at: [0, 0] });
  });
});

test('the command that lifts the blade is the one that ends every shape', () => {
  const machine: Machine = {
    unitX: 40,
    unitY: 40,
    feedAxis: 'x',
    language: 'hpgl',
    init: 'IN;',
    areaWidth: 600,
  };
  for (const language of ['hpgl', 'dmpl'] as const) {
    const m = { ...machine, language };
    const commands = encode([line.pts], { machine: m, origin: [0, 0] });
    expect(liftBlade(m)).toEqual(commands.at(-2));
  }
  expect(liftBlade(machine).text).toBe('PU;');
});

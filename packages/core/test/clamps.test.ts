import { expect, test } from 'vitest';
import { suggestClamps } from '../src';

const gap = { at: 370, clear: 20 };
const clamps = (from: number, to: number) => suggestClamps(from, to, gap);

test('one near each edge and one in the middle: A4 at the right end', () => {
  expect(clamps(95, 305)).toEqual([110, 200, 290]);
});
test('the full width', () => {
  expect(clamps(95, 690)).toEqual([110, 395, 675]);
});
test('never above the gap between the rollers, wherever the material lies', () => {
  for (let from = 95; from < 660; from += 7) {
    for (let width = 20; from + width <= 690; width += 13) {
      const found = clamps(from, from + width);
      for (const at of found) {
        expect(Math.abs(at - 370)).toBeGreaterThanOrEqual(20);
        expect(at).toBeGreaterThanOrEqual(from + 10);
        expect(at).toBeLessThanOrEqual(from + width - 10);
      }
      found.slice(1).forEach((at, i) => {
        expect(at - found[i]!).toBeGreaterThanOrEqual(40);
      });
    }
  }
});
test('the middle one moves aside for the gap', () => {
  expect(clamps(265, 475)).toEqual([280, 350, 460]);
});
test('narrow material takes fewer', () => {
  expect(clamps(95, 170)).toEqual([110, 155]);
  expect(clamps(95, 135)).toEqual([115]);
  expect(clamps(360, 380)).toEqual([]);
});

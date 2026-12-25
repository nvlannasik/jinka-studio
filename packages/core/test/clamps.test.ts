import { expect, test } from 'vitest';
import { suggestClamps } from '../src';

const gap = { at: 370, width: 10 };
const clamps = (from: number, to: number) => suggestClamps(from, to, gap, 30);

test('one near each edge and one in the middle: A4 at the right end', () => {
  expect(clamps(95, 305)).toEqual([115, 200, 285]);
});
test('the full width', () => {
  expect(clamps(95, 690)).toEqual([115, 395, 670]);
});
test('always whole on the material and beside the gap, wherever the material lies', () => {
  for (let from = 95; from < 660; from += 7) {
    for (let width = 20; from + width <= 690; width += 13) {
      const found = clamps(from, from + width);
      for (const at of found) {
        expect(Math.abs(at - 370)).toBeGreaterThanOrEqual(20);
        expect(at).toBeGreaterThanOrEqual(from + 15);
        expect(at).toBeLessThanOrEqual(from + width - 15);
      }
      found.slice(1).forEach((at, i) => {
        expect(at - found[i]!).toBeGreaterThanOrEqual(40);
      });
    }
  }
});
test('the middle one moves aside for the gap', () => {
  expect(clamps(265, 475)).toEqual([285, 350, 455]);
});
test('narrow material takes fewer', () => {
  expect(clamps(95, 180)).toEqual([115, 160]);
  expect(clamps(95, 135)).toEqual([115]);
  // 3 cm fits exactly one clamp, anything narrower none.
  expect(clamps(97, 127)).toEqual([112]);
  expect(clamps(97, 126)).toEqual([]);
  expect(clamps(350, 390)).toEqual([]);
});

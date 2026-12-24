import { expect, test } from 'vitest';
import { keepInside, zoomAt } from '../src/viewport';

const whole = { s: 2, start: 0, from: 0 };

test('what is under the pointer stays there', () => {
  const at = [300, 120] as [number, number];
  const seen = (v: typeof whole) => [v.start + at[0] / v.s, v.from + at[1] / v.s];
  const near = zoomAt(whole, at, 3);
  expect(near.s).toBeCloseTo(6);
  expect(seen(near)).toEqual(seen(whole).map((mm) => expect.closeTo(mm)));
  const back = zoomAt(near, at, 1 / 3);
  expect(back.start).toBeCloseTo(0);
  expect(back.from).toBeCloseTo(0);
});
test('zooming in stops where a millimeter is large enough', () => {
  expect(zoomAt(whole, [0, 0], 1000).s).toBe(60);
});
test('the picture cannot be pushed away from the material', () => {
  const size = [400, 200] as [number, number];
  const end = [210, 297] as [number, number];
  expect(keepInside({ s: 4, start: -50, from: -1 }, size, end)).toEqual({ s: 4, start: 0, from: 0 });
  // 400 pixels are 100 mm, so the last 100 of the 210 mm are shown.
  expect(keepInside({ s: 4, start: 900, from: 900 }, size, end)).toEqual({ s: 4, start: 110, from: 247 });
  // Everything fits.
  expect(keepInside({ s: 1, start: 30, from: 0 }, size, end).start).toBe(0);
});

import { expect, test } from 'vitest';
import { marksOn } from '../src/marks';
import type { Settings } from '../src/settings';

test('the marks never move, because sheets were printed with them', () => {
  const a4 = { materialWidth: 210, materialLength: 297 } as Settings;
  expect(marksOn(a4)).toEqual([
    [8, 8],
    [202, 8],
    [8, 269],
  ]);
});

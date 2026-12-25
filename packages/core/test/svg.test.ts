import { expect, test } from 'vitest';
import { toSvg } from '../src';

test('outlines become one SVG shape at its real size', () => {
  const svg = toSvg(
    [
      {
        closed: true,
        pts: [
          [10, 20],
          [30, 20],
          [30, 30.12346],
        ],
      },
      {
        closed: false,
        pts: [
          [10, 20],
          [12, 25],
        ],
      },
    ],
    2,
  );
  expect(svg).toContain('width="40mm" height="20.2469mm" viewBox="0 0 40 20.2469"');
  expect(svg).toContain('d="M0 0L40 0L40 20.2469ZM0 0L4 10"');
  expect(svg).toContain('fill-rule="evenodd"');
});

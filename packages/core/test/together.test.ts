import { expect, test } from 'vitest';
import {
  alignItems,
  bounds,
  extent,
  footprint,
  type LayoutItem,
  layout,
  type Path,
  type Point,
  turnItems,
  unitsOf,
} from '../src';

const path = (...pts: Point[]): Path => ({ closed: true, pts });
const item = (across: number, along: number, width: number, height: number, group?: number): LayoutItem => ({
  paths: [path([0, 0], [width, 0], [width, height / 2], [width / 2, height], [0, height])],
  width,
  height,
  rotate: 0,
  across,
  along,
  ...(group !== undefined && { group }),
});

test('objects turned together look like one drawing that is turned', () => {
  const options = { mirror: false, copies: 1, gap: 0, margin: 5 };
  const items = [item(2, 3, 30, 20), item(40, 10, 10, 50)];
  const drawn = layout(items, { ...options, margin: 0 }, 500);
  const all = bounds(drawn);
  // The same lines as a single object. `layout` turns by half a circle, so the document is turned back first.
  const upright = drawn.map((p) => ({
    ...p,
    pts: p.pts.map(([x, y]): Point => [all.x + all.w - x, all.y + all.h - y]),
  }));
  const one = { paths: upright, width: all.w, height: all.h, rotate: 90 as const, across: 2, along: 3 };
  const points = (paths: Path[]) =>
    paths.flatMap((p) => p.pts.map((q) => q.map((n) => Math.round(n * 1e6) / 1e6)));
  expect(points(layout(turnItems(items), options, 500))).toEqual(points(layout([one], options, 500)));
});
test('turning four times changes nothing', () => {
  const items = [item(2, 3, 30, 20), item(40, 10, 10, 50)];
  expect(turnItems(turnItems(turnItems(turnItems(items))))).toEqual(items);
});

test('a group is one unit, whichever objects lie between its members', () => {
  const [a, b, c, d] = [item(0, 0, 1, 1, 7), item(1, 0, 1, 1), item(2, 0, 1, 1, 7), item(3, 0, 1, 1)];
  expect(unitsOf([a!, b!, c!, d!])).toEqual([[a, c], [b], [d]]);
});

test('units are aligned with an edge or the middle, and a group keeps its shape', () => {
  const items = [item(10, 0, 20, 10), item(50, 30, 10, 10, 1), item(60, 50, 30, 10, 1)];
  const at = (edge: 'min' | 'center' | 'max', axis: 'x' | 'y') =>
    alignItems(items, axis, edge, extent(items)).map((o) => (axis === 'x' ? o.across : o.along));
  // Everything lies between 10 and 90 across, and the group is 40 wide.
  expect(at('min', 'x')).toEqual([10, 10, 20]);
  expect(at('center', 'x')).toEqual([40, 30, 40]);
  expect(at('max', 'x')).toEqual([70, 50, 60]);
  expect(at('max', 'y')).toEqual([50, 30, 50]);
  // Too large for the material: never below zero.
  expect(alignItems([item(5, 5, 100, 10)], 'x', 'max', { x: 0, y: 0, w: 60, h: 60 })[0]!.across).toBe(0);
  expect(footprint(alignItems([item(5, 5, 20, 10)], 'x', 'center', { x: 0, y: 0, w: 60, h: 60 })[0]!).x).toBe(
    20,
  );
});

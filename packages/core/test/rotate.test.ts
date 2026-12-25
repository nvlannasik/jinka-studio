import { describe, expect, test } from 'vitest';
import {
  bounds,
  type Corner,
  cornerOf,
  cornerScale,
  extent,
  footprint,
  frameAround,
  isInside,
  type LayoutItem,
  layout,
  mirrorItems,
  type Point,
  rotateItems,
} from '../src';

/** An L, so that a wrong turn or a missing mirror shows. */
const item = (change: Partial<LayoutItem> = {}): LayoutItem => ({
  paths: [
    {
      closed: true,
      pts: [
        [0, 0],
        [40, 0],
        [40, 5],
        [10, 5],
        [10, 20],
        [0, 20],
      ],
    },
  ],
  width: 40,
  height: 20,
  rotate: 0,
  across: 50,
  along: 60,
  ...change,
});
const plain = { mirror: false, copies: 1, gap: 3, margin: 0 };
const pointsOf = (items: LayoutItem[], mirror = false) =>
  layout(items, { ...plain, mirror }, 500).flatMap((p) => p.pts);
const middleOf = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }): Point => [
  x + w / 2,
  y + h / 2,
];
const isClose = (a: Point[], b: Point[]) =>
  a.forEach((p, i) => {
    expect(p[0]).toBeCloseTo(b[i]![0], 3);
    expect(p[1]).toBeCloseTo(b[i]![1], 3);
  });
/** Clockwise, when x is to the right and y is down. */
const spin = (points: Point[], degrees: number, [cx, cy]: Point) => {
  const a = (degrees * Math.PI) / 180;
  return points.map(
    ([x, y]): Point => [
      cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a),
      cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a),
    ],
  );
};

describe('any angle', () => {
  test.each([15, 90, 123.4, 200, 359])('%s degrees turns the lines around the middle', (degrees) => {
    const before = item();
    const [after] = rotateItems([before], degrees);
    expect(after!.rotate).toBeCloseTo(degrees, 6);
    isClose(pointsOf([after!]), spin(pointsOf([before]), degrees, middleOf(footprint(before))));
  });
  test('what it covers holds the turned rectangle exactly', () => {
    const [turned] = rotateItems(
      [
        item({
          paths: [
            {
              closed: true,
              pts: [
                [0, 0],
                [40, 0],
                [40, 20],
                [0, 20],
              ],
            },
          ],
        }),
      ],
      30,
    );
    const [covered, drawn] = [footprint(turned!), bounds(layout([turned!], plain, 500))];
    for (const side of ['x', 'y', 'w', 'h'] as const) expect(covered[side]).toBeCloseTo(drawn[side], 3);
  });
  test('several objects turn as one drawing', () => {
    const items = [item(), item({ across: 100, along: 90, rotate: 25, width: 20, height: 10 })];
    const middle = middleOf(extent(items));
    isClose(pointsOf(rotateItems(items, 40)), spin(pointsOf(items), 40, middle));
  });
  test('there and back again gives the same, and a full turn is no turn', () => {
    const items = [item(), item({ across: 100, rotate: 90 })];
    expect(rotateItems(items, 360)).toEqual(items);
    expect(rotateItems(items, 0)).toEqual(items);
    const back = rotateItems(rotateItems([item()], 33), -33)[0]!;
    expect(back.rotate).toBe(0);
    expect(back.across).toBeCloseTo(50, 3);
  });
  test('at the edge of the material it moves inwards, never below zero', () => {
    const items = rotateItems([item({ across: 0, along: 0 }), item({ across: 0, along: 30 })], 45);
    const { x, y } = extent(items);
    expect(Math.min(x, y)).toBe(0);
    for (const o of items) expect(Math.min(o.across, o.along)).toBeGreaterThanOrEqual(0);
  });
  test('mirroring still gives the mirror image in the same place', () => {
    const items = [item({ rotate: 20 }), item({ across: 120, rotate: 300 })];
    const { x, w } = extent(items);
    isClose(
      pointsOf(mirrorItems(items), true),
      pointsOf(items).map(([px, py]): Point => [2 * x + w - px, py]),
    );
  });
});

describe('the frame around what is chosen', () => {
  const far: Corner = { x: 1, y: 1 };
  const near: Corner = { x: 0, y: 0 };
  test('is tilted with a single object, and straight around several', () => {
    const [turned] = rotateItems([item()], 30);
    const frame = frameAround([turned!]);
    expect([frame.w, frame.h, frame.tilt]).toEqual([40, 20, 30]);
    isClose(
      [cornerOf(frame, near), cornerOf(frame, far)],
      spin(
        [
          [50, 60],
          [90, 80],
        ],
        30,
        [70, 70],
      ),
    );
    expect(frameAround([turned!, item()])).toEqual({ ...extent([turned!, item()]), tilt: 0 });
  });
  test('lies on the object at quarter turns', () => {
    const turned = item({ rotate: 270 });
    expect(frameAround([turned])).toEqual({ ...footprint(turned), tilt: 0 });
    const [more] = rotateItems([turned], 10);
    expect(frameAround([more!])).toMatchObject({ w: 20, h: 40, tilt: 10 });
  });
  test('knows what is beside a tilted object', () => {
    const frame = frameAround(rotateItems([item()], 45));
    expect(isInside(frame, [70, 70])).toBe(true);
    // Within its footprint, but beside the object.
    expect(isInside(frame, [84, 56])).toBe(false);
    expect(isInside(frame, [83, 83])).toBe(true);
  });
  test('dragging a tilted corner scales along the tilted diagonal', () => {
    const frame = frameAround(rotateItems([item()], 30));
    const [fixed, corner] = [cornerOf(frame, near), cornerOf(frame, far)];
    const twice: Point = [2 * corner[0] - fixed[0], 2 * corner[1] - fixed[1]];
    expect(cornerScale(frame, far, twice)).toBeCloseTo(2);
  });
  test('a tilted object cannot grow off the material either', () => {
    const [turned] = rotateItems([item({ across: 5, along: 5 })], 30);
    const scale = cornerScale(frameAround([turned!]), near, [-900, -900]);
    const fixed = cornerOf(frameAround([turned!]), far);
    const { x, y } = footprint(turned!);
    // Everything moves away from the fixed corner by this factor.
    const nearest = [fixed[0] - (fixed[0] - x) * scale, fixed[1] - (fixed[1] - y) * scale];
    expect(Math.min(...nearest)).toBeCloseTo(0, 6);
  });
});

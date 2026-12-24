import { describe, expect, test } from 'vitest';
import { bounds, footprint, type LayoutItem, layout, type Path, pack, type Rotation } from '../src';

/** An L shape, so that a wrong turn shows. */
const shape: Path = {
  closed: true,
  pts: [
    [0, 0],
    [4, 0],
    [4, 6],
    [10, 6],
    [10, 20],
    [0, 20],
  ],
};
const item = (width: number, height: number, change: Partial<LayoutItem> = {}): LayoutItem => ({
  paths: [shape],
  width,
  height,
  rotate: 0,
  across: 0,
  along: 0,
  ...change,
});
const margin = 5;
/** Cuts what was packed, on material of `width` + 2 margins, and returns the box of every shape. */
const cut = ({ items, copies }: { items: LayoutItem[]; copies: number }, width: number, gap: number) =>
  layout(items, { mirror: false, copies, gap, margin }, width + 2 * margin).map((p) => bounds([p]));
function expectApart(boxes: ReturnType<typeof cut>, width: number, gap: number) {
  const eps = 1e-6;
  for (const [i, a] of boxes.entries()) {
    expect(a.x).toBeGreaterThanOrEqual(margin - eps);
    expect(a.y).toBeGreaterThanOrEqual(margin - eps);
    expect(a.x + a.w).toBeLessThanOrEqual(margin + width + eps);
    for (const b of boxes.slice(i + 1))
      expect(
        Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h),
      ).toBeGreaterThanOrEqual(gap - eps);
  }
}
const lengthOf = (boxes: ReturnType<typeof cut>) => Math.max(...boxes.map((b) => b.y + b.h)) - margin;

describe('packing', () => {
  test('copies of a long sticker are turned when that saves material', () => {
    // Upright, one row of 6 is 90 long. Turned, each row holds 2.
    const packed = pack([item(30, 90)], { copies: 6, gap: 3, width: 200 })!;
    expect(lengthOf(cut(packed, 200, 3))).toBe(90);
    // On narrow material 2 fit upright, in 3 rows of 90. Turned they are 6 rows of 30.
    const narrow = pack([item(30, 90)], { copies: 6, gap: 3, width: 90 })!;
    expect(narrow.items[0]!.rotate % 180).toBe(90);
    expect(lengthOf(cut(narrow, 90, 3))).toBe(6 * 33 - 3);
  });

  test('different objects fill the width, without touching', () => {
    const sizes = [
      [80, 40],
      [30, 90],
      [50, 50],
      [20, 20],
      [60, 25],
      [45, 70],
      [15, 60],
      [35, 35],
    ] as const;
    let along = 0;
    const column = sizes.map(([w, h]) => {
      const placed = item(w, h, { along });
      along += h + 3;
      return placed;
    });
    const packed = pack(column, { copies: 1, gap: 3, width: 200 })!;
    const boxes = cut(packed, 200, 3);
    expectApart(boxes, 200, 3);
    const area = sizes.reduce((sum, [w, h]) => sum + w * h, 0);
    // At least 70% of the used material is covered.
    expect(area / (200 * lengthOf(boxes))).toBeGreaterThan(0.7);
  });

  test('objects that lie on each other stay together, also when turned', () => {
    const together = [item(30, 100), item(10, 20, { across: 12, along: 70, rotate: 90 })];
    const packed = pack(together, { copies: 2, gap: 3, width: 100 })!;
    expect(packed.items[0]!.rotate).toBe(90);
    expect(packed.items[1]!.rotate).toBe(180);
    // The same drawing, turned as a whole: every distance between two points is still the same.
    const points = (items: LayoutItem[]) =>
      layout(items, { mirror: false, copies: 1, gap: 3, margin: 0 }, 500).flatMap((p) => p.pts);
    const [before, after] = [points(together), points(packed.items)];
    before.forEach((a, i) => {
      before.forEach((b, j) => {
        const [c, d] = [after[i]!, after[j]!];
        expect(Math.hypot(c[0] - d[0], c[1] - d[1])).toBeCloseTo(Math.hypot(a[0] - b[0], a[1] - b[1]), 6);
      });
    });
  });

  test('an arrangement that cannot be improved is left alone', () => {
    const items = [item(50, 20), item(40, 20, { across: 60, rotate: 180 as Rotation })];
    expect(pack(items, { copies: 1, gap: 3, width: 200 })!.items).toBe(items);
  });

  test('objects that overlap the edge or are too large', () => {
    const [placed] = pack([item(150, 30, { across: 100 })], { copies: 1, gap: 3, width: 200 })!.items;
    expect(footprint(placed!)).toMatchObject({ x: 0, y: 0 });
    expect(pack([item(250, 30)], { copies: 1, gap: 3, width: 200 })!.items[0]!.rotate).toBe(90);
    expect(pack([item(250, 210)], { copies: 1, gap: 3, width: 200 })).toBeNull();
    expect(pack([], { copies: 1, gap: 3, width: 200 })).toBeNull();
  });
});

describe('filling a sheet', () => {
  test('takes as many copies as fit, turned if that gives more', () => {
    // Upright: 3 across and 3 along. Turned: 2 across and 4 along.
    const packed = pack([item(60, 90)], { copies: 1, gap: 3, width: 200, fillLength: 280 })!;
    expect(packed.copies).toBe(9);
    const boxes = cut(packed, 200, 3);
    expect(boxes).toHaveLength(9);
    expectApart(boxes, 200, 3);
    expect(lengthOf(boxes)).toBeLessThanOrEqual(280);
  });
  test('gives nothing when not even one fits', () => {
    expect(pack([item(60, 90)], { copies: 1, gap: 3, width: 70, fillLength: 50 })).toBeNull();
  });
  test('stays within the largest number of copies', () => {
    expect(pack([item(5, 5)], { copies: 1, gap: 0, width: 500, fillLength: 2000 })!.copies).toBe(500);
  });
});

test('many objects are arranged without a noticeable wait', () => {
  const many = Array.from({ length: 60 }, (_, i) =>
    item(10 + ((i * 7) % 40), 10 + ((i * 13) % 50), { along: i * 70 }),
  );
  const started = performance.now();
  const packed = pack(many, { copies: 20, gap: 3, width: 585 })!;
  expect(performance.now() - started).toBeLessThan(1500);
  expectApart(cut({ ...packed, copies: 1 }, 585, 3), 585, 3);
});

test('a group stays together, also when its members do not overlap', () => {
  const at = (across: number, along: number, width: number, height: number, group?: number) =>
    ({ width, height, rotate: 0, across, along, ...(group && { group }) }) as const;
  const items = [at(0, 0, 10, 10, 1), at(0, 100, 10, 10, 1), at(0, 200, 30, 30)];
  const packed = pack(items, { copies: 1, gap: 2, width: 200 })!.items;
  const [a, b] = packed as [(typeof packed)[0], (typeof packed)[0]];
  expect(Math.hypot(a.across - b.across, a.along - b.along)).toBeCloseTo(100);
});

import { describe, expect, test } from 'vitest';
import { cornerScale, snap } from '../src';

const box = { x: 20, y: 10, w: 40, h: 20, tilt: 0 };

describe('dragging a corner', () => {
  const far = { x: 1, y: 1 } as const;
  const near = { x: 0, y: 0 } as const;
  test('scales from the opposite corner', () => {
    expect(cornerScale(box, far, [60, 30])).toBeCloseTo(1);
    expect(cornerScale(box, far, [100, 50])).toBeCloseTo(2);
    expect(cornerScale(box, near, [40, 20])).toBeCloseTo(0.5);
    expect(cornerScale(box, { x: 1, y: 0 }, [40, 20])).toBeCloseTo(0.5);
  });
  test('beside the diagonal the nearest size on it counts', () => {
    expect(cornerScale(box, far, [60 - 10, 30 + 20])).toBeCloseTo(1);
  });
  test('never grows off the material', () => {
    // The far edges are at 60 and 30: 1.5 times as large reaches 0 in both directions.
    expect(cornerScale(box, near, [-500, -500])).toBeCloseTo(1.5);
    expect(cornerScale({ ...box, y: 0 }, near, [-500, -500])).toBeCloseTo(1);
  });
  test('never collapses or turns over', () => {
    expect(cornerScale(box, far, [-500, -500])).toBeCloseTo(1 / 40);
  });
  test('a straight line can be resized too', () => {
    expect(cornerScale({ x: 0, y: 0, w: 50, h: 0.1, tilt: 0 }, far, [100, 7])).toBeCloseTo(2, 1);
  });
});

describe('snapping', () => {
  const lines = { x: { end: 200, center: 100 }, y: null };
  const to = (x: number, y: number, others = [box]) => snap({ x, y, w: 30, h: 8 }, others, lines, 3, 2);
  test('nothing near: stays where it is', () => {
    expect(to(140, 70)).toEqual({ x: 140, y: 70, guides: {} });
  });
  test('edges and middle of the material', () => {
    expect(to(1.5, 70)).toEqual({ x: 0, y: 70, guides: { x: 0 } });
    expect(to(171, 70)).toEqual({ x: 170, y: 70, guides: { x: 200 } });
    expect(to(84, 70)).toEqual({ x: 85, y: 70, guides: { x: 100 } });
  });
  test('edges and middle of another object', () => {
    expect(to(140, 11)).toEqual({ x: 140, y: 10, guides: { y: 10 } });
    expect(to(140, 21)).toEqual({ x: 140, y: 22, guides: { y: 30 } });
    expect(to(140, 15)).toEqual({ x: 140, y: 16, guides: { y: 20 } });
  });
  test('keeps the gap beside another object instead of touching it', () => {
    expect(to(62, 70)).toEqual({ x: 63, y: 70, guides: { x: 63 } });
    expect(to(140, 34)).toEqual({ x: 140, y: 33, guides: { y: 33 } });
  });
  test('the nearest one wins, and never before the start of the material', () => {
    expect(to(19.5, 70).x).toBe(20);
    expect(snap({ x: 0.5, y: 70, w: 30, h: 8 }, [{ x: 12, y: 0, w: 5, h: 5 }], lines, 3, 5).x).toBe(0);
  });
});

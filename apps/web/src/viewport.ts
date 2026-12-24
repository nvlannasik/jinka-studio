import type { Point } from '@jinka/core';

/** The part of the material that is shown. */
export interface Viewport {
  /** Pixels per mm. */
  s: number;
  /** What lies at the rulers, in mm from the machine origin: across, and along the feed. */
  start: number;
  from: number;
}

const MAX_SCALE = 60;

/** `at` is the pointer, in pixels from the rulers. What is under it stays there. */
export function zoomAt({ s, start, from }: Viewport, at: Point, factor: number): Viewport {
  const next = Math.min(MAX_SCALE, s * factor);
  const by = 1 / s - 1 / next;
  return { s: next, start: start + at[0] * by, from: from + at[1] * by };
}

/** Shows no empty space beyond 0 and `end`, in mm. `size` is the room for the picture, in pixels. */
export function keepInside(v: Viewport, size: Point, end: Point): Viewport {
  const keep = (mm: number, i: 0 | 1) => Math.max(0, Math.min(mm, end[i] - size[i] / v.s));
  return { ...v, start: keep(v.start, 0), from: keep(v.from, 1) };
}

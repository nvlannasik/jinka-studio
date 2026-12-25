import type { Box, Point } from './geometry';
import { extent, type Placed, rotatePoint } from './layout';

/** 1 is the side farthest from the start of the cut. */
export interface Corner {
  x: 0 | 1;
  y: 0 | 1;
}

/** A box turned around its middle by less than 90 degrees. */
export interface Frame extends Box {
  tilt: number;
}

const MIN_SIZE_MM = 1;

const middleOf = ({ x, y, w, h }: Box): Point => [x + w / 2, y + h / 2];

/** Lies on the edges of a single object, and is straight around several. */
export function frameAround(items: Placed[]): Frame {
  const all = extent(items);
  const [only, second] = items;
  const tilt = only && !second ? only.rotate % 90 : 0;
  if (!only || !tilt) return { ...all, tilt: 0 };
  const [w, h] = only.rotate % 180 > 90 ? [only.height, only.width] : [only.width, only.height];
  const [x, y] = middleOf(all);
  return { x: x - w / 2, y: y - h / 2, w, h, tilt };
}

export const cornerOf = (frame: Frame, { x, y }: Corner): Point =>
  rotatePoint([frame.x + x * frame.w, frame.y + y * frame.h], frame.tilt, middleOf(frame));

export const opposite = ({ x, y }: Corner) => ({ x: 1 - x, y: 1 - y }) as Corner;

export function isInside(frame: Frame, point: Point): boolean {
  const [x, y] = rotatePoint(point, -frame.tilt, middleOf(frame));
  return x >= frame.x && x <= frame.x + frame.w && y >= frame.y && y <= frame.y + frame.h;
}

/** How much larger a frame becomes when one corner is dragged to `to` and the opposite corner stays in place. */
export function cornerScale(frame: Frame, corner: Corner, to: Point): number {
  const fixed = cornerOf(frame, opposite(corner));
  const dragged = cornerOf(frame, corner);
  const [dx, dy] = [dragged[0] - fixed[0], dragged[1] - fixed[1]];
  // The proportions are locked, so only the way along the diagonal counts.
  const wanted = ((to[0] - fixed[0]) * dx + (to[1] - fixed[1]) * dy) / (dx * dx + dy * dy);
  const corners = ([0, 1] as const).flatMap((x) => ([0, 1] as const).map((y) => cornerOf(frame, { x, y })));
  // All of it moves away from the fixed corner, until something reaches zero.
  const largest = ([0, 1] as const).map((axis) => {
    const reach = fixed[axis] - Math.min(...corners.map((c) => c[axis]));
    return reach > 1e-9 ? fixed[axis] / reach : Infinity;
  });
  return Math.min(Math.max(wanted, MIN_SIZE_MM / Math.max(frame.w, frame.h)), ...largest);
}

/** Where the last object may end, and the middle of the material. */
export interface SnapLines {
  end: number;
  center: number;
}
export interface Snapped {
  x: number;
  y: number;
  /** The lines it was aligned to. */
  guides: { x?: number; y?: number };
}

/**
 * Aligns a box that is being moved with the material and with the other objects, when it is at most `tolerance` away.
 * Beside another object it keeps `gap`, because touching edges would be cut twice.
 */
export function snap(
  box: Box,
  others: Box[],
  lines: { x: SnapLines | null; y: SnapLines | null },
  gap: number,
  tolerance: number,
): Snapped {
  const axis = (from: number, size: number, ranges: [from: number, to: number][], line: SnapLines | null) => {
    const options: { at: number; guide: number }[] = [
      { at: 0, guide: 0 },
      ...(line
        ? [
            { at: line.end - size, guide: line.end },
            { at: line.center - size / 2, guide: line.center },
          ]
        : []),
      ...ranges.flatMap(([a, b]) => [
        { at: a, guide: a },
        { at: b - size, guide: b },
        { at: (a + b - size) / 2, guide: (a + b) / 2 },
        { at: b + gap, guide: b + gap },
        { at: a - gap - size, guide: a - gap },
      ]),
    ];
    const near = options
      .filter(({ at }) => at >= 0 && Math.abs(at - from) <= tolerance)
      .sort((p, q) => Math.abs(p.at - from) - Math.abs(q.at - from))[0];
    return near ?? { at: from, guide: undefined };
  };
  const x = axis(
    box.x,
    box.w,
    others.map((o) => [o.x, o.x + o.w]),
    lines.x,
  );
  const y = axis(
    box.y,
    box.h,
    others.map((o) => [o.y, o.y + o.h]),
    lines.y,
  );
  return {
    x: x.at,
    y: y.at,
    guides: {
      ...(x.guide !== undefined && { x: x.guide }),
      ...(y.guide !== undefined && { y: y.guide }),
    },
  };
}

import type { Box, Point } from './geometry';

/** 1 is the side farthest from the start of the cut. */
export interface Corner {
  x: 0 | 1;
  y: 0 | 1;
}

const MIN_SIZE_MM = 1;

/** How much larger a box becomes when one corner is dragged to `to` and the opposite corner stays in place. */
export function cornerScale({ x, y, w, h }: Box, corner: Corner, to: Point): number {
  const [dx, dy] = [corner.x ? w : -w, corner.y ? h : -h];
  const [fixedX, fixedY] = [corner.x ? x : x + w, corner.y ? y : y + h];
  // The proportions are locked, so only the way along the diagonal counts.
  const wanted = ((to[0] - fixedX) * dx + (to[1] - fixedY) * dy) / (dx * dx + dy * dy);
  const largest = Math.min(corner.x ? Infinity : (x + w) / w, corner.y ? Infinity : (y + h) / h);
  return Math.min(Math.max(wanted, MIN_SIZE_MM / Math.max(w, h)), largest);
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

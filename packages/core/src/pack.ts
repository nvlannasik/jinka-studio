import type { Box } from './geometry';
import { columnsIn, extent, footprint, type Placed, type Rotation } from './layout';

export interface PackOptions {
  copies: number;
  gap: number;
  /** Room for objects across the material, between both margins. */
  width: number;
  /** Room along the material. When given, it is filled with as many copies as fit. */
  fillLength?: number;
}

export const MAX_COPIES = 500;

/**
 * Arranges the design so that all copies together use the least length of material. Turns by 90 degrees where that
 * helps. Gives the same `items` when they already lie as well as that, and null when something does not fit.
 *
 * Objects that overlap are one drawing, so they stay together. Only boxes are fitted, not the shapes inside them.
 */
export function pack<T extends Placed>(
  items: T[],
  { copies, gap, width, fillLength }: PackOptions,
): { items: T[]; copies: number } | null {
  if (!items.length) return null;
  let best: { items: T[]; copies: number; length: number } | null = null;
  const consider = (candidate: T[]) => {
    const all = extent(candidate);
    if (all.x + all.w > width + EPSILON) return;
    const columns = columnsIn(width - all.x, all.w, gap);
    const rowsThatFit =
      fillLength === undefined ? 0 : Math.floor((fillLength - all.y + gap + EPSILON) / (all.h + gap));
    const count = fillLength === undefined ? copies : Math.min(MAX_COPIES, columns * rowsThatFit);
    if (count < 1) return;
    const length = all.y + Math.ceil(count / columns) * (all.h + gap) - gap;
    if (!best || count > best.copies || (count === best.copies && length < best.length - EPSILON))
      best = { items: candidate, copies: count, length };
  };
  consider(items);

  const groups = overlapping(items).map((members) => ({
    members,
    box: extent(members.map((i) => items[i]!)),
  }));
  const narrowest = Math.max(...groups.map(({ box }) => Math.min(box.w, box.h)));
  // Copies repeat the whole design, so also try designs narrow enough to lie beside each other.
  for (let columns = 1; columns <= (fillLength === undefined ? copies : MAX_COPIES); columns++) {
    const strip = (width + gap) / columns - gap;
    if (strip + EPSILON < narrowest) break;
    for (const order of ORDERS) {
      const sorted = [...groups].sort((a, b) => order(b.box) - order(a.box));
      const places = place(
        sorted.map((g) => g.box),
        strip,
        gap,
      );
      if (!places) continue;
      const arranged = items.slice();
      sorted.forEach(({ members, box }, g) => {
        const { x, y, isTurned } = places[g]!;
        for (const i of members) {
          const item = items[i]!;
          const f = footprint(item);
          arranged[i] = {
            ...item,
            rotate: ((item.rotate + (isTurned ? 90 : 0)) % 360) as Rotation,
            across: tidy(x + (isTurned ? box.y + box.h - f.y - f.h : f.x - box.x)),
            along: tidy(y + (isTurned ? f.x - box.x : f.y - box.y)),
          };
        }
      });
      consider(arranged);
    }
  }
  return best && { items: (best as { items: T[] }).items, copies: (best as { copies: number }).copies };
}

const EPSILON = 1e-6;
const tidy = (mm: number) => Math.round(mm * 1e4) / 1e4;

/** Which boxes are placed first. None is best for every design, so all are tried. */
const ORDERS: ((box: Box) => number)[] = [
  ({ w, h }) => Math.max(w, h),
  ({ w, h }) => w * h,
  ({ w, h }) => Math.min(w, h),
  ({ h }) => h,
];

/** Indexes of items that overlap, directly or through others. */
function overlapping(items: Placed[]): number[][] {
  const boxes = items.map(footprint);
  const isOver = (a: Box, b: Box) =>
    a.x < b.x + b.w - EPSILON &&
    b.x < a.x + a.w - EPSILON &&
    a.y < b.y + b.h - EPSILON &&
    b.y < a.y + a.h - EPSILON;
  let groups: number[][] = [];
  boxes.forEach((box, i) => {
    const touches = (group: number[]) => group.some((j) => isOver(box, boxes[j]!));
    groups = [...groups.filter((g) => !touches(g)), [...groups.filter(touches).flat(), i]];
  });
  return groups;
}

/** Puts every box at the lowest place that is still free, on top of what is there (a skyline). */
function place(boxes: Box[], width: number, gap: number) {
  // Every box takes its gap along on the far sides, so the last one may stick out by that much.
  const limit = width + gap;
  let skyline = [{ x: 0, y: 0, w: limit }];
  const places: { x: number; y: number; isTurned: boolean }[] = [];
  for (const box of boxes) {
    let best: { x: number; y: number; w: number; h: number; isTurned: boolean } | null = null;
    for (const isTurned of [false, true]) {
      const w = (isTurned ? box.h : box.w) + gap;
      const h = (isTurned ? box.w : box.h) + gap;
      for (const { x } of skyline) {
        if (x + w > limit + EPSILON) break;
        let y = 0;
        for (const s of skyline) if (s.x < x + w - EPSILON && s.x + s.w > x + EPSILON) y = Math.max(y, s.y);
        if (!best || y + h < best.y + best.h - EPSILON) best = { x, y, w, h, isTurned };
      }
    }
    if (!best) return null;
    const { x, y, w, h, isTurned } = best;
    places.push({ x, y, isTurned });
    const end = x + w;
    skyline = [
      ...skyline.filter((s) => s.x < x - EPSILON).map((s) => ({ ...s, w: Math.min(s.w, x - s.x) })),
      { x, y: y + h, w },
      ...skyline
        .filter((s) => s.x + s.w > end + EPSILON)
        .map((s) => (s.x < end ? { x: end, y: s.y, w: s.x + s.w - end } : s)),
    ];
  }
  return places;
}

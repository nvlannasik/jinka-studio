import type { Box } from './geometry';
import { columnsIn, extent, footprint, overlaps, type Placed, tidy, turnItems } from './layout';

export interface PackOptions {
  copies: number;
  gap: number;
  /** Room for objects across the material, between both margins. */
  width: number;
  /** Room along the material. When given, it is filled with as many copies as fit. */
  fillLength?: number;
  /** What was cut from this material before. Nothing is put there. */
  used?: Box[];
}

export const MAX_COPIES = 500;

/**
 * Arranges the design so that all copies together use the least length of material. Turns by 90 degrees where that
 * helps. Gives the same `items` when they already lie as well as that, and null when something does not fit.
 *
 * Objects that overlap are one drawing, so they stay together, like the objects of a group. Only boxes are fitted, not the shapes inside them.
 *
 * Copies are a grid of the whole design, which cannot go around what was `used`. There they become items themselves:
 * the design comes back several times in a row, with `copies` at 1.
 */
export function pack<T extends Placed>(
  items: T[],
  { copies, gap, width, fillLength, used = [] }: PackOptions,
): { items: T[]; copies: number } | null {
  if (!items.length) return null;
  const drawings = inseparable(items).map((members) => ({
    members,
    box: extent(members.map((i) => items[i]!)),
  }));
  if (used.length) {
    const around = packAround(items, drawings, { copies, gap, width, fillLength, used });
    return around && { items: around, copies: 1 };
  }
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

  const narrowest = Math.max(...drawings.map(({ box }) => Math.min(box.w, box.h)));
  // Copies repeat the whole design, so also try designs narrow enough to lie beside each other.
  for (let columns = 1; columns <= (fillLength === undefined ? copies : MAX_COPIES); columns++) {
    const strip = (width + gap) / columns - gap;
    if (strip + EPSILON < narrowest) break;
    for (const order of ORDERS) {
      const sorted = sortedBy(order, drawings);
      const places = place(
        sorted.map((d) => d.box),
        { width: strip, gap },
      );
      if (places.length === sorted.length) consider(moved(items, sorted, places));
    }
  }
  return best && { items: (best as { items: T[] }).items, copies: (best as { copies: number }).copies };
}

const EPSILON = 1e-6;

interface Drawing {
  /** Indexes of the items in it. */
  members: number[];
  box: Box;
}
interface Spot {
  x: number;
  y: number;
  isTurned: boolean;
}

/** The items after each drawing went to its place. */
function moved<T extends Placed>(items: T[], drawings: Drawing[], places: Spot[]): T[] {
  const result = items.slice();
  drawings.forEach(({ members, box }, d) => {
    const { x, y, isTurned } = places[d]!;
    const drawing = members.map((i) => items[i]!);
    (isTurned ? turnItems(drawing) : drawing).forEach((item, k) => {
      result[members[k]!] = {
        ...item,
        across: tidy(x + item.across - box.x),
        along: tidy(y + item.along - box.y),
      };
    });
  });
  return result;
}

/** Every copy of the design, one after the other. The same `items` when they already lie as well as that. */
function packAround<T extends Placed>(
  items: T[],
  drawings: Drawing[],
  {
    copies,
    gap,
    width,
    fillLength,
    used,
  }: Required<Omit<PackOptions, 'fillLength'>> & {
    fillLength: number | undefined;
  },
): T[] | null {
  const isFull = fillLength !== undefined;
  const wanted = isFull ? Math.max(1, Math.floor(MAX_COPIES / items.length)) : copies;
  let best: { copies: number; length: number; arrange: () => T[] } | null = null;
  const consider = (candidate: NonNullable<typeof best>) => {
    if (
      !best ||
      candidate.copies > best.copies ||
      (candidate.copies === best.copies && candidate.length < best.length - EPSILON)
    )
      best = candidate;
  };

  const all = extent(items);
  const isFree = drawings.every(({ box: { x, y, w, h } }) => {
    const roomy = { x: x - gap, y: y - gap, w: w + 2 * gap, h: h + 2 * gap };
    return !used.some((u) => overlaps(roomy, u));
  });
  const fits = all.x + all.w <= width + EPSILON && all.y + all.h <= (fillLength ?? Infinity) + EPSILON;
  if ((isFull || copies === 1) && isFree && fits)
    consider({ copies: 1, length: all.y + all.h, arrange: () => items });

  for (const order of drawings.length > 1 ? ORDERS : [ORDERS[0]!]) {
    const sorted = sortedBy(order, drawings);
    /** The largest of all copies go first, unless it is not known yet how many copies there will be. */
    const at = (copy: number, d: number) => (isFull ? copy * sorted.length + d : d * wanted + copy);
    const boxes: Box[] = [];
    for (let copy = 0; copy < wanted; copy++) {
      sorted.forEach(({ box }, d) => {
        boxes[at(copy, d)] = box;
      });
    }
    for (const turns of TURNS) {
      const places = place(boxes, { width, gap, used, turns, length: fillLength });
      const count = isFull
        ? Math.floor(places.length / sorted.length)
        : places.length < boxes.length
          ? 0
          : copies;
      if (!count) continue;
      const tops = places
        .slice(0, count * sorted.length)
        .map(({ y, isTurned }, i) => y + (isTurned ? boxes[i]!.w : boxes[i]!.h));
      consider({
        copies: count,
        length: Math.max(...tops),
        arrange: () =>
          Array.from({ length: count }, (_, copy) =>
            moved(
              items,
              sorted,
              sorted.map((_, d) => places[at(copy, d)]!),
            ),
          ).flat(),
      });
    }
  }
  return best && (best as { arrange: () => T[] }).arrange();
}

/** Whether a box may be turned. Many equal ones sometimes fit better when all lie the same way. */
const TURNS = [[false, true], [false], [true]];

/** Which boxes are placed first. None is best for every design, so all are tried. */
const ORDERS: ((box: Box) => number)[] = [
  ({ w, h }) => Math.max(w, h),
  ({ w, h }) => w * h,
  ({ w, h }) => Math.min(w, h),
  ({ h }) => h,
];

const sortedBy = (order: (box: Box) => number, drawings: Drawing[]) =>
  [...drawings].sort((a, b) => order(b.box) - order(a.box));

/** Indexes of items that overlap or are grouped, directly or through others. */
function inseparable(items: Placed[]): number[][] {
  const boxes = items.map(footprint);
  let groups: number[][] = [];
  boxes.forEach((box, i) => {
    const touches = (group: number[]) =>
      group.some(
        (j) =>
          overlaps(box, boxes[j]!) || (items[i]!.group !== undefined && items[i]!.group === items[j]!.group),
      );
    groups = [...groups.filter((g) => !touches(g)), [...groups.filter(touches).flat(), i]];
  });
  return groups;
}

/**
 * Puts every box at the lowest place that is still free, also between and before what is there. Stops at the first box
 * that has no place, so there may be fewer places than boxes.
 */
function place(
  boxes: Box[],
  {
    width,
    gap,
    used = [],
    turns = TURNS[0]!,
    length = Infinity,
  }: { width: number; gap: number; used?: Box[]; turns?: boolean[]; length?: number | undefined },
): Spot[] {
  // Every box takes its gap along on the far sides, so the last one may stick out by that much.
  const [limit, end] = [width + gap + EPSILON, length + gap + EPSILON];
  const taken = used.map((b) => ({ ...b, w: b.w + gap, h: b.h + gap })).sort((a, b) => a.y - b.y);
  const starts = new Set([0, ...taken.map((b) => b.x + b.w).filter((x) => x > 0)]);
  /** The lowest place found before, for each size and start. Room only gets less, so it is never lower later on. */
  const known = new Map<string, Map<number, number>>();
  const places: Spot[] = [];
  for (const box of boxes) {
    let best: (Box & Spot) | null = null;
    for (const isTurned of turns) {
      const w = (isTurned ? box.h : box.w) + gap;
      const h = (isTurned ? box.w : box.h) + gap;
      const size = `${w} ${h}`;
      const lowest = known.get(size) ?? new Map<number, number>();
      known.set(size, lowest);
      for (const x of starts) {
        if (x + w > limit) continue;
        let y = lowest.get(x) ?? 0;
        if (best && y + h > best.y + best.h + EPSILON) continue;
        for (const b of taken) {
          if (b.x >= x + w - EPSILON || b.x + b.w <= x + EPSILON) continue;
          if (y + h <= b.y + EPSILON) break;
          y = Math.max(y, b.y + b.h);
          // Already worse than another place.
          if (best && y + h > best.y + best.h + EPSILON) break;
        }
        lowest.set(x, y);
        if (y + h > end) continue;
        const lower = best ? best.y + best.h - y - h : Infinity;
        if (lower > EPSILON || (lower > -EPSILON && best!.isTurned === isTurned && x < best!.x))
          best = { x, y, w, h, isTurned };
      }
    }
    if (!best) break;
    const { x, y, w, h, isTurned } = best;
    places.push({ x, y, isTurned });
    starts.add(x + w);
    const next = taken.findIndex((b) => b.y > y);
    taken.splice(next < 0 ? taken.length : next, 0, { x, y, w, h });
  }
  return places;
}

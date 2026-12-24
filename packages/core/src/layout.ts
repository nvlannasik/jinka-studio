import { areaOf, type Box, bounds, type Path, type Point } from './geometry';

export type Rotation = 0 | 90 | 180 | 270;
/** One object of the design. */
export interface LayoutItem {
  paths: Path[];
  /** Size before rotation. */
  width: number;
  height: number;
  /** Clockwise, as seen from the front of the machine. */
  rotate: Rotation;
  /** Place of the corner nearest to the start of the cut, not counting the margin. */
  across: number;
  along: number;
  /** Objects with the same number stay together. */
  group?: number;
}
export type Placed = Omit<LayoutItem, 'paths'>;
/** For the whole design. */
export interface LayoutOptions {
  /** Mirrors every object in itself, before rotation. See `mirrorItems`. */
  mirror: boolean;
  copies: number;
  gap: number;
  /** Distance from the machine origin. */
  margin: number;
}

/** What the object covers on the material: x is across, y is along, not counting the margin. */
export function footprint(o: Placed): Box {
  const [w, h] = o.rotate % 180 ? [o.height, o.width] : [o.width, o.height];
  return { x: o.across, y: o.along, w, h };
}

export function extent(items: Placed[]): Box {
  const boxes = items.map(footprint);
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    w: Math.max(...boxes.map((b) => b.x + b.w)) - x,
    h: Math.max(...boxes.map((b) => b.y + b.h)) - y,
  };
}

/**
 * Places the design in machine space: [across the roll, along the roll], in mm from the start of the cut.
 *
 * Seen from the front the machine origin is at the bottom right, across grows to the left and along grows up.
 * An upright document (x right, y down) is therefore turned by 180 degrees, which v1 did not do.
 */
export function layout(items: LayoutItem[], o: LayoutOptions, availableWidth: number): Path[] {
  const placed = items
    .flatMap((item) => place(item, o.mirror))
    // Small shapes (holes) are cut before what surrounds them, while the material is still held.
    .map((path) => ({ path, area: areaOf(path) }))
    .sort((a, b) => a.area - b.area)
    .map((sorted) => sorted.path);

  return copyPlaces(items, o, availableWidth).flatMap(([across, along]) => {
    const [dx, dy] = [o.margin + across, o.margin + along];
    return placed.map((p) => ({ closed: p.closed, pts: p.pts.map(([x, y]): Point => [x + dx, y + dy]) }));
  });
}

/** How far each copy is moved from the first one. */
export function copyPlaces(
  items: Placed[],
  o: Omit<LayoutOptions, 'mirror'>,
  availableWidth: number,
): Point[] {
  const { x: start, w, h } = extent(items);
  const columns = columnsIn(availableWidth - 2 * o.margin - start, w, o.gap);
  return Array.from({ length: o.copies }, (_, i) => [
    (i % columns) * (w + o.gap),
    Math.floor(i / columns) * (h + o.gap),
  ]);
}

/** How many copies fit beside each other. At least one: too large a design is refused by the encoder. */
export const columnsIn = (room: number, width: number, gap: number) =>
  Math.max(1, Math.floor((room + gap + 1e-6) / (width + gap)));

function place(item: LayoutItem, mirror: boolean): Path[] {
  const { width, height, across, along } = item;
  const box = bounds(item.paths);
  const sx = width / (box.w || 1);
  const sy = height / (box.h || 1);
  const turn = (item.rotate + 180) % 360;
  return item.paths.map((p) => ({
    closed: p.closed,
    pts: p.pts.map(([px, py]): Point => {
      const x = mirror ? width - (px - box.x) * sx : (px - box.x) * sx;
      const y = (py - box.y) * sy;
      if (turn === 90) return [height - y + across, x + along];
      if (turn === 180) return [width - x + across, height - y + along];
      if (turn === 270) return [y + across, width - x + along];
      return [x + across, y + along];
    }),
  }));
}

/**
 * New places and turns for when mirroring is switched on or off. Together with `LayoutOptions.mirror` the whole design
 * becomes its mirror image, and stays where it was.
 */
export function mirrorItems<T extends Placed>(items: T[]): T[] {
  const all = extent(items);
  return items.map((item) => {
    const { x, w } = footprint(item);
    return {
      ...item,
      across: 2 * all.x + all.w - x - w,
      rotate: ((360 - item.rotate) % 360) as Rotation,
    };
  });
}

/** Drops the noise of adding and subtracting. */
export const tidy = (mm: number) => Math.round(mm * 1e4) / 1e4;

/** Turns objects clockwise by 90 degrees as if they were one drawing. The corner nearest to the start stays. */
export function turnItems<T extends Placed>(items: T[]): T[] {
  const all = extent(items);
  return items.map((item) => {
    const { x, y, h } = footprint(item);
    return {
      ...item,
      rotate: ((item.rotate + 90) % 360) as Rotation,
      across: tidy(all.x + all.y + all.h - y - h),
      along: tidy(all.y + x - all.x),
    };
  });
}

/** What moves as one: a group, or an object without a group. */
export function unitsOf<T extends Placed>(items: T[]): T[][] {
  const units: T[][] = [];
  for (const item of items) {
    const unit = item.group !== undefined && units.find(([first]) => first!.group === item.group);
    if (unit) unit.push(item);
    else units.push([item]);
  }
  return units;
}

/** `min` is the side nearest to the start of the cut. Each unit is aligned within the box, but never below zero. */
export function alignItems<T extends Placed>(
  items: T[],
  axis: 'x' | 'y',
  edge: 'min' | 'center' | 'max',
  within: Box,
): T[] {
  const [size, name] = axis === 'x' ? (['w', 'across'] as const) : (['h', 'along'] as const);
  const share = { min: 0, center: 0.5, max: 1 }[edge];
  const moves = new Map(
    unitsOf(items).flatMap((unit) => {
      const box = extent(unit);
      const to = Math.max(0, within[axis] + (within[size] - box[size]) * share);
      return unit.map((item) => [item, to - box[axis]] as const);
    }),
  );
  return items.map((item) => ({ ...item, [name]: tidy(item[name] + moves.get(item)!) }));
}

/** Where a new object does not cover the others: beside them, or behind them when the material is too narrow. */
export function findSpot(
  items: Placed[],
  size: Pick<Placed, 'width' | 'height' | 'rotate'>,
  gap: number,
  availableWidth: number,
): { across: number; along: number } {
  if (!items.length) return { across: 0, along: 0 };
  const all = extent(items);
  const across = all.x + all.w + gap;
  const { w } = footprint({ ...size, across, along: 0 });
  if (across + w <= availableWidth) return { across, along: 0 };
  return { across: 0, along: all.y + all.h + gap };
}

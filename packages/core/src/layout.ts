import { areaOf, bounds, type Path, type Point } from './geometry';

export type Rotation = 0 | 90 | 180 | 270;
export interface LayoutOptions {
  /** Size of the design before rotation. */
  width: number;
  height: number;
  /** Clockwise, as seen from the front of the machine. */
  rotate: Rotation;
  mirror: boolean;
  copies: number;
  gap: number;
  /** Distance from the machine origin. */
  margin: number;
}

/**
 * Places the design in machine space: [across the roll, along the roll], in mm from the start of the cut.
 *
 * Seen from the front the machine origin is at the bottom right, across grows to the left and along grows up.
 * An upright document (x right, y down) is therefore turned by 180 degrees, which v1 did not do.
 */
export function layout(design: Path[], o: LayoutOptions, availableWidth: number): Path[] {
  const box = bounds(design);
  const sx = o.width / (box.w || 1);
  const sy = o.height / (box.h || 1);
  const turn = (o.rotate + 180) % 360;
  const placed = design
    .map((p) => ({
      closed: p.closed,
      pts: p.pts.map(([px, py]): Point => {
        const x = o.mirror ? o.width - (px - box.x) * sx : (px - box.x) * sx;
        const y = (py - box.y) * sy;
        if (turn === 90) return [o.height - y, x];
        if (turn === 180) return [o.width - x, o.height - y];
        if (turn === 270) return [y, o.width - x];
        return [x, y];
      }),
    }))
    // Small shapes (holes) are cut before what surrounds them, while the material is still held.
    .map((path) => ({ path, area: areaOf(path) }))
    .sort((a, b) => a.area - b.area)
    .map((item) => item.path);

  const [w, h] = turn % 180 ? [o.height, o.width] : [o.width, o.height];
  const columns = Math.max(1, Math.floor((availableWidth - o.margin + o.gap + 1e-6) / (w + o.gap)));
  return Array.from({ length: o.copies }, (_, i) => {
    const dx = o.margin + (i % columns) * (w + o.gap);
    const dy = o.margin + Math.floor(i / columns) * (h + o.gap);
    return placed.map((p) => ({ closed: p.closed, pts: p.pts.map(([x, y]): Point => [x + dx, y + dy]) }));
  }).flat();
}

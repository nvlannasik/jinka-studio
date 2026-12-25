import { type Path, type Point, placePaths } from '@jinka/core';
import type { DesignObject } from './useDesign';

/** One color of an object, on the material but not counting the margin. */
export interface Layer {
  paths: Path[];
  color: string;
  rule: 'nonzero' | 'evenodd';
  /** Ends where the blade cuts, so the color must go on a little further. */
  isCut: boolean;
}

/** What is printed of a text, a shape or an SVG, the lowest first. An image has its own colors. */
export function layersOf(object: DesignObject, mirror: boolean): Layer[] {
  const { fill, backing, letters, paths, image, text, printOnly } = object;
  if (image) return [];
  const isCut = !printOnly;
  const hasBacking = text !== undefined && text.spec.cut !== 'text';
  const layer = (all: Path[], color: string | undefined, isCut: boolean): Layer[] => {
    const closed = all.filter((p) => p.closed);
    if (!color || !closed.length) return [];
    // An SVG says nothing reliable about the direction of its holes.
    const rule = text ? 'nonzero' : 'evenodd';
    return [{ paths: placePaths(object, closed, mirror), color, rule, isCut }];
  };
  return hasBacking
    ? [...layer(paths, backing, isCut), ...layer(letters ?? [], fill, false)]
    : layer(paths, fill, isCut);
}
export const isPrintable = (o: DesignObject) => o.image !== undefined || layersOf(o, false).length > 0;

/** Adds the lines to the current path. Skips points closer than half a pixel, like `stroke`. */
function trace(g: CanvasRenderingContext2D, paths: Path[], at: (q: Point) => Point) {
  g.beginPath();
  for (const { pts } of paths) {
    let [x, y] = at(pts[0]!);
    g.moveTo(x, y);
    for (const q of pts) {
      const [nx, ny] = at(q);
      if (Math.hypot(nx - x, ny - y) < 0.5) continue;
      g.lineTo(nx, ny);
      [x, y] = [nx, ny];
    }
    g.closePath();
  }
}

/** Something that is neither cut nor printed gets a dashed line in `none`, so it can still be found. */
export function paint(
  g: CanvasRenderingContext2D,
  object: DesignObject,
  mirror: boolean,
  none: string,
  at: (q: Point) => Point,
) {
  const layers = layersOf(object, mirror);
  for (const { paths, color, rule } of layers) {
    trace(g, paths, at);
    g.fillStyle = color;
    g.fill(rule);
  }
  if (!object.printOnly || object.image || layers.length) return;
  trace(g, placePaths(object, object.paths, mirror), at);
  g.strokeStyle = none;
  g.lineWidth = 1;
  g.setLineDash([3, 3]);
  g.stroke();
  g.setLineDash([]);
}

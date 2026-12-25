import { type Box, bounds, type Path, type Point, placePaths } from '@jinka/core';
import { isPicture } from './pictures';
import type { DesignObject } from './useDesign';

/** One color of an object, on the material but not counting the margin. */
export interface Layer {
  paths: Path[];
  color: string;
  rule: 'nonzero' | 'evenodd';
  /** Ends where the blade cuts, so the color must go on a little further. */
  isCut: boolean;
}

/** What is printed in a color that was picked, the lowest first. */
export function layersOf(object: DesignObject, mirror: boolean): Layer[] {
  const { fill, backing, letters, paths, image, text, svg, printOnly } = object;
  if (image) return [];
  const isCut = !printOnly;
  const layer = (all: Path[], color: string | undefined, isCut: boolean): Layer[] => {
    const closed = all.filter((p) => p.closed);
    if (!color || !closed.length) return [];
    // An SVG says nothing reliable about the direction of its holes.
    const rule = text ? 'nonzero' : 'evenodd';
    return [{ paths: placePaths(object, closed, mirror), color, rule, isCut }];
  };
  if (hasBacking(object))
    return [...layer(paths, backing, isCut), ...(text ? layer(letters ?? [], fill, false) : [])];
  return svg?.isColored ? [] : layer(paths, fill, isCut);
}
/** Whether there is a line around it, with room for another color. */
export const hasBacking = ({ text, svg }: DesignObject) =>
  text ? text.spec.cut !== 'text' : svg?.isColored === true && svg.cut === 'outline';
/** What is hidden was cut before, so further copies are none of its business. */
export const placesOf = (o: DesignObject, places: Point[]): Point[] => (o.hidden ? [[0, 0]] : places);
export const isPrintable = (o: DesignObject) => isPicture(o) || layersOf(o, false).length > 0;

/** What the object may cover in print, in mm from the start of the cut. The colors of an SVG can go past its lines. */
export function printBoxOf(object: DesignObject, mirror: boolean, margin: number): Box {
  const areas = [object.box, ...(object.svg?.isColored ? [object.svg.art.region] : [])].map(
    ({ x, y, w, h }): Path => ({
      closed: true,
      pts: [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ],
    }),
  );
  const b = bounds(placePaths(object, areas, mirror));
  return { ...b, x: b.x + margin, y: b.y + margin };
}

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

/** Something that is neither cut nor printed gets a dashed line in `none`, so it can still be found. What is hidden is
 * a shadow, to show which part of the material is used. */
export function paint(
  g: CanvasRenderingContext2D,
  object: DesignObject,
  mirror: boolean,
  none: string,
  at: (q: Point) => Point,
) {
  const layers = object.hidden ? [] : layersOf(object, mirror);
  for (const { paths, color, rule } of layers) {
    trace(g, paths, at);
    g.fillStyle = color;
    g.fill(rule);
  }
  if (!object.hidden && (!object.printOnly || isPicture(object) || layers.length)) return;
  trace(g, placePaths(object, object.paths, mirror), at);
  if (object.hidden) {
    g.save();
    g.globalAlpha *= 0.15;
    g.fillStyle = none;
    g.fill();
    g.restore();
  }
  g.strokeStyle = none;
  g.lineWidth = 1;
  g.setLineDash([3, 3]);
  g.stroke();
  g.setLineDash([]);
}

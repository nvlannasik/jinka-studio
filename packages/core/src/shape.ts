import { cleanPaths, type Path } from './geometry';
import { parsePath } from './svgPath';

export interface ShapeSpec {
  kind: 'box' | 'ellipse';
  /** Of the corners of a box, in mm. */
  radius: number;
}

const FLATTEN_MM = 0.01;

/** Lines of a shape whose top left corner is at 0,0. */
export function shapePaths({ kind, radius }: ShapeSpec, w: number, h: number): Path[] {
  const [rx, ry] =
    kind === 'ellipse' ? [w / 2, h / 2] : [Math.min(radius, w / 2, h / 2), Math.min(radius, w / 2, h / 2)];
  const corner = (x: number, y: number) => (rx > 0 ? `A${rx} ${ry} 0 0 1 ${x} ${y}` : '');
  const d = `M${rx} 0H${w - rx}${corner(w, ry)}V${h - ry}${corner(w - rx, h)}H${rx}${corner(0, h - ry)}V${ry}${corner(rx, 0)}Z`;
  return cleanPaths(parsePath(d, FLATTEN_MM));
}

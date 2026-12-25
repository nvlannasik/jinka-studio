import { bounds, type Path } from './geometry';

const short = (n: number) => String(Math.round(n * 1e4) / 1e4);

/** An SVG file of outlines given in mm, `scale` times as large. One shape, so holes stay holes. */
export function toSvg(paths: Path[], scale = 1): string {
  const box = bounds(paths);
  const d = paths
    .map(({ pts, closed }) => {
      const points = pts.map(([x, y]) => `${short((x - box.x) * scale)} ${short((y - box.y) * scale)}`);
      return `M${points.join('L')}${closed ? 'Z' : ''}`;
    })
    .join('');
  const [w, h] = [short(box.w * scale), short(box.h * scale)];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}"><path fill-rule="evenodd" d="${d}"/></svg>\n`;
}

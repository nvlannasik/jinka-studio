import { bounds, dist, type Path, type Point } from './geometry';
import { type Command, encode } from './hpgl';
import { checkOnSheet, inMachine, type JobOptions } from './job';
import { MARK_ARM_MM } from './register';
import { toolpath } from './toolpath';

/** A dash and the gap after it, in mm. Shorter ones keep the pen going up and down for minutes. */
const PERIOD_MM = 5;
const DASH = 0.6;

/** Cuts a line into dashes. They are stretched a little, so the last gap of a closed line is like the others. */
export function dash(line: Point[]): Point[][] {
  const total = line.slice(1).reduce((sum, q, i) => sum + dist(line[i]!, q), 0);
  if (!(total > 0)) return [];
  const count = Math.max(1, Math.round(total / PERIOD_MM));
  const period = total / count;
  const dashes: Point[][] = Array.from({ length: count }, () => []);
  let from = 0;
  line.slice(1).forEach((b, i) => {
    const a = line[i]!;
    const length = dist(a, b);
    if (!length) return;
    const at = (mm: number): Point => {
      const t = (mm - from) / length;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    };
    const to = from + length;
    for (let n = Math.floor(from / period); n < count && n * period < to; n++) {
      const [start, end] = [Math.max(from, n * period), Math.min(to, (n + DASH) * period)];
      if (end - start < 1e-6) continue;
      if (!dashes[n]!.length) dashes[n]!.push(at(start));
      dashes[n]!.push(at(end));
    }
    from = to;
  });
  return dashes.filter((points) => points.length > 1);
}

/** What a pen draws on a sheet in place of a printer: the marks, the art, and dashes where it will be cut. */
export function penDrawing(marks: Point[], art: Path[], cut: Path[]): Point[][] {
  // A pen draws where it is, so there is no offset to make up for.
  const lines = (paths: Path[]) => paths.map((p) => toolpath(p, 0, 0)).filter((line) => line.length > 1);
  const crosses = marks.flatMap(([x, y]): Point[][] => [
    [
      [x - MARK_ARM_MM, y],
      [x + MARK_ARM_MM, y],
    ],
    [
      [x, y - MARK_ARM_MM],
      [x, y + MARK_ARM_MM],
    ],
  ]);
  return [...crosses, ...lines(art), ...lines(cut).flatMap(dash)];
}

/** The commands for `penDrawing`, wherever the sheet lies. Throws an EncodeError for anything beside it. */
export function encodeDrawing(marks: Point[], art: Path[], cut: Path[], o: JobOptions): Command[] {
  const lines = penDrawing(marks, art, cut).map((pts): Path => ({ closed: false, pts }));
  checkOnSheet(bounds(lines), o);
  return encode(
    inMachine(lines, o).map(({ pts }) => pts),
    o,
  );
}

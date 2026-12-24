import { bounds, dist, type Path, type Point } from './geometry';
import { type Command, EncodeError, type EncodeOptions, encode } from './hpgl';
import { type LayoutItem, type LayoutOptions, layout } from './layout';
import { toolpath } from './toolpath';

export interface JobOptions extends LayoutOptions, Omit<EncodeOptions, 'penUp'> {
  /** Drag knife offset in mm; 0 for a pen. */
  offset: number;
  /** How far closed shapes are cut past their start, in mm. */
  overcut: number;
}
export interface Job {
  /** Outlines as they will appear on the material: [across, along] mm from the start of the cut. */
  paths: Path[];
  /** Empty when there is a problem, so a blocked job has nothing to send. */
  commands: Command[];
  problem?: EncodeError;
  cutLength: number;
  travelLength: number;
  feedLength: number;
  shapeCount: number;
}

export function buildJob(design: LayoutItem[], o: JobOptions): Job {
  const paths = layout(design, o, o.machine.areaWidth - o.origin[0]);
  const toolpaths = paths.map((p) => toolpath(p, o.offset, o.overcut)).filter((t) => t.length > 1);

  let [cutLength, travelLength, feedLength] = [0, 0, 0];
  let last: Point = [0, 0];
  for (const t of toolpaths) {
    travelLength += dist(last, t[0]!);
    t.forEach((p, i) => {
      if (i) cutLength += dist(t[i - 1]!, p);
      if (p[1] > feedLength) feedLength = p[1];
    });
    last = t.at(-1)!;
  }

  const job: Job = { paths, commands: [], cutLength, travelLength, feedLength, shapeCount: toolpaths.length };
  try {
    job.commands = encode(toolpaths, o);
  } catch (e) {
    if (!(e instanceof EncodeError)) throw e;
    job.problem = e;
  }
  return job;
}

/** Rectangle around the design, to check its place with the blade up. */
export function frameToolpath(paths: Path[]): Point[] {
  const { x, y, w, h } = bounds(paths);
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
    [x, y],
  ];
}

/** 20 x 30 mm letter F, 5 mm from the start of the cut. Same machine coordinates as v1. */
export function testShape(): Path {
  const f: Point[] = [
    [0, 0],
    [20, 0],
    [20, 6],
    [6, 6],
    [6, 12],
    [16, 12],
    [16, 18],
    [6, 18],
    [6, 30],
    [0, 30],
  ];
  return { closed: true, pts: f.map(([x, y]) => [x + 5, y + 5]) };
}

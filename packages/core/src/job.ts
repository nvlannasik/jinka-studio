import { applyMatrix, type Box, bounds, dist, type Matrix, type Path, type Point } from './geometry';
import { type Command, EncodeError, type EncodeOptions, encode } from './hpgl';
import { copyPlaces, type LayoutItem, type LayoutOptions, layout } from './layout';
import { toolpath } from './toolpath';

export interface JobOptions extends LayoutOptions, Omit<EncodeOptions, 'penUp'> {
  /** Drag knife offset in mm; 0 for a pen. */
  offset: number;
  /** How far closed shapes are cut past their start, in mm. */
  overcut: number;
  /** Adds a rectangle around everything, so the waste can be peeled off in one piece. */
  weedBox?: boolean;
  /**
   * A printed sheet. The design is laid out on it, wherever the cut starts. `matrix` tells how it lies in the machine:
   * from the sheet to the machine origin. Until that is known, the sheet is taken to start where the cut does.
   */
  sheet?: { width: number; length: number; matrix?: Matrix | undefined } | undefined;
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
  /** Around the design as it lies in the machine, to check its place with the blade up. */
  frame: Point[];
  /** How far each copy lies from the first. */
  places: Point[];
}

/** From a place on the sheet to the machine, counted from the start of the cut. */
export function inMachine(paths: Path[], { sheet, origin }: JobOptions): Path[] {
  if (!sheet?.matrix) return paths;
  const [a, b, c, d, e, f] = sheet.matrix;
  return applyMatrix(paths, [a, b, c, d, e - origin[0], f - origin[1]]);
}

/** The encoder only knows how far the machine goes. A printed sheet can lie anywhere in it. */
export function checkOnSheet({ x, y, w, h }: Box, { sheet }: JobOptions) {
  if (!sheet) return;
  if (Math.min(x, y) < 0) throw new EncodeError('before-origin', Math.min(x, y));
  if (x + w > sheet.width) throw new EncodeError('beyond-width', x + w);
  if (y + h > sheet.length) throw new EncodeError('beyond-length', y + h);
}

export function buildJob(design: LayoutItem[], o: JobOptions): Job {
  const width = o.sheet?.width ?? o.machine.areaWidth - o.origin[0];
  const length = o.sheet?.length ?? (o.machine.areaLength ?? Number.POSITIVE_INFINITY) - o.origin[1];
  const paths = layout(design, o, width);
  if (o.weedBox) paths.push(weedBox(paths, o, width, length));
  const toolpaths = inMachine(paths, o)
    .map((p) => toolpath(p, o.offset, o.overcut))
    .filter((t) => t.length > 1);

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

  const box = bounds(paths);
  const job: Job = {
    paths,
    commands: [],
    cutLength,
    travelLength,
    feedLength: o.sheet ? box.y + box.h : feedLength,
    shapeCount: toolpaths.length,
    places: copyPlaces(design, o, width),
    frame: inMachine([{ closed: true, pts: frameToolpath(paths) }], o)[0]!.pts,
  };
  try {
    checkOnSheet(box, o);
    job.commands = encode(toolpaths, o);
  } catch (e) {
    if (!(e instanceof EncodeError)) throw e;
    job.problem = e;
  }
  return job;
}

/** As far from the design as the stickers from each other, but on the material, with room for the blade offset. */
function weedBox(paths: Path[], { gap, offset }: JobOptions, width: number, length: number): Path {
  const { x, y, w, h } = bounds(paths);
  const low = (edge: number) => Math.min(edge, Math.max(edge - gap, offset));
  const high = (edge: number, end: number) => Math.max(edge, Math.min(edge + gap, end - offset));
  const [x0, y0] = [low(x), low(y)];
  const x1 = high(x + w, width);
  const y1 = high(y + h, length);
  return {
    closed: true,
    pts: [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
  };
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

export const TEST_BOX_MM = 150;

/** A large square to measure. The long leg of the F inside runs along the feed, so the sides cannot be mixed up. */
export function testBox(): Path[] {
  const [near, far] = [5, 5 + TEST_BOX_MM];
  const f = testShape();
  return [
    { ...f, pts: f.pts.map(([x, y]) => [x + 15, y + 15]) },
    {
      closed: true,
      pts: [
        [near, near],
        [far, near],
        [far, far],
        [near, far],
      ],
    },
  ];
}

/** Machine units per mm that make something of `intended` mm really that size, when it came out as `measured` mm. */
export const calibrate = (unitsPerMm: number, intended: number, measured: number) =>
  Math.round(((unitsPerMm * intended) / measured) * 1000) / 1000;

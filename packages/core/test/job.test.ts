import { describe, expect, test } from 'vitest';
import {
  bounds,
  buildJob,
  type Command,
  calibrate,
  EncodeError,
  encode,
  encodeMove,
  frameToolpath,
  type JobOptions,
  type LayoutItem,
  type Path,
  type Point,
  type Rotation,
  testBox,
  testShape,
  toolpath,
} from '../src';
import { samplePaths } from './sample';
import { golden, v1 } from './v1';

const text = (commands: Command[]) => commands.map((c) => c.text).join('');
const box = bounds(samplePaths);

// rotate 180: v1 drew the document upside down as seen from the machine front.
type Options = JobOptions & Omit<LayoutItem, 'paths'>;
const defaults: Options = {
  across: 0,
  along: 0,
  width: 92.2,
  height: 45,
  rotate: 180,
  mirror: false,
  copies: 1,
  gap: 3,
  margin: 5,
  offset: 0.25,
  overcut: 1,
  origin: [0, 0],
  machine: { unitX: 40, unitY: 40, feedAxis: 'x', language: 'hpgl', init: 'IN;', areaWidth: 630 },
};
/** One object, the way v1 worked. */
const build = (paths: Path[], o: Options) => buildJob([{ ...o, paths }], o);
const v1Options = (o: Options) => ({
  w: o.width,
  h: o.height,
  rot: (o.rotate + 180) % 360,
  mirror: o.mirror,
  copies: o.copies,
  gap: o.gap,
  margin: o.margin,
  off: o.offset,
  over: o.overcut,
  area: o.machine.areaWidth,
  ux: o.machine.unitX,
  uy: o.machine.unitY,
  axis: o.machine.feedAxis,
  init: o.machine.init,
  lang: o.machine.language,
  org: o.origin,
  ctrl: !!o.control,
  vs: o.control?.speed,
  fs: o.control?.force,
  vu: o.control?.speedUnit,
});
const v1Job = (o: Options) => {
  const opts = v1Options(o);
  const paths = v1.layout({ box, paths: samplePaths }, opts).paths;
  return v1.toHPGL(
    paths.map((p) => v1.toolpath(p, o.offset, o.overcut)).filter((t) => t.length > 1),
    opts,
  );
};
const codeOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof EncodeError ? e.code : e;
  }
  return 'no error';
};

describe('golden files', () => {
  test('letter F', () => {
    const commands = encode([toolpath(testShape(), 0.25, 1)], defaults);
    expect(text(commands)).toBe(golden('tes-huruf-f.plt'));
  });
  test('sample, 1 copy', () => {
    expect(text(build(samplePaths, defaults).commands)).toBe(golden('contoh-1x.plt'));
  });
  test('sample, 8 copies with speed and force', () => {
    const job = build(samplePaths, {
      ...defaults,
      copies: 8,
      control: { speed: 100, force: 60, speedUnit: 1 },
    });
    expect(text(job.commands)).toBe(golden('contoh-8x-vs100-fs60.plt'));
  });
});

describe('same commands and distances as v1', () => {
  const m = defaults.machine;
  const cases: [string, Partial<Options>][] = [
    ...([0, 90, 180, 270] as Rotation[]).flatMap((rotate): [string, Partial<Options>][] => [
      [`rotate ${rotate}`, { rotate, copies: 7 }],
      [`rotate ${rotate} mirrored`, { rotate, mirror: true }],
    ]),
    ['pen: no offset, no overcut', { offset: 0, overcut: 0 }],
    ['large offset and overcut', { offset: 1, overcut: 9 }],
    ['moved origin', { origin: [120.5, 33.3] }],
    ['stretched', { width: 30, height: 80 }],
    ['calibrated units', { machine: { ...m, unitX: 39.45, unitY: 39.6 } }],
    ['feed on Y', { machine: { ...m, feedAxis: 'y' } }],
    ['DMPL', { machine: { ...m, language: 'dmpl' } }],
    ['speed in cm/s', { control: { speed: 250, force: 90, speedUnit: 10 } }],
  ];
  test.each(cases)('%s', (_name, change) => {
    const o = { ...defaults, ...change };
    const job = build(samplePaths, o);
    expect(job.problem).toBeUndefined();
    expect(job.commands.map((c) => [c.text, c.mm])).toEqual(v1Job(o).map((c) => [c.s, c.mm]));
  });
});

test('rotate 0 looks upright from the machine front', () => {
  // Origin is bottom right as seen from the front: the top left corner of the design is farthest away.
  const corner = [
    {
      closed: false,
      pts: [
        [0, 0],
        [10, 0],
        [10, 20],
      ] as Point[],
    },
  ];
  const job = build(corner, { ...defaults, rotate: 0, width: 10, height: 20, margin: 5 });
  expect(job.paths[0]!.pts).toEqual([
    [15, 25],
    [5, 25],
    [5, 5],
  ]);
});

test('copies wrap within what is left beside a moved origin', () => {
  // v1 counted columns over the full width, so moving the origin blocked the job.
  const job = build(samplePaths, { ...defaults, copies: 6, origin: [400, 0] });
  expect(job.problem).toBeUndefined();
  expect(bounds(job.paths).w).toBeCloseTo(2 * 92.2 + 3, 1);
});

test('job statistics', () => {
  const line = [
    {
      closed: false,
      pts: [
        [0, 0],
        [100, 0],
      ] as Point[],
    },
  ];
  const job = build(line, {
    ...defaults,
    rotate: 180,
    width: 100,
    height: 1,
    margin: 0,
    offset: 0,
    overcut: 0,
  });
  expect(job).toMatchObject({ cutLength: 100, travelLength: 0, feedLength: 0 });
});

describe('nothing outside the cutting area is ever encoded', () => {
  test('negative position is refused, where v1 silently bent the shape', () => {
    const job = build(samplePaths, { ...defaults, margin: 0 });
    expect(job.problem?.code).toBe('before-origin');
    expect(job.commands).toEqual([]);
  });
  test('too wide', () => {
    const job = build(samplePaths, { ...defaults, origin: [560, 0] });
    expect(job.problem?.code).toBe('beyond-width');
    expect(job.commands).toEqual([]);
  });
  test('letter F near the edge, which v1 did not check', () => {
    expect(codeOf(() => encode([toolpath(testShape(), 0.25, 1)], { ...defaults, origin: [620, 0] }))).toBe(
      'beyond-width',
    );
  });
  test('too far along the roll', () => {
    expect(
      codeOf(() =>
        encode(
          [
            [
              [0, 0],
              [0, 5001],
            ],
          ],
          defaults,
        ),
      ),
    ).toBe('beyond-length');
  });
  test('past the end of a sheet', () => {
    const machine = { ...defaults.machine, areaLength: 40 };
    expect(build(samplePaths, { ...defaults, machine }).problem?.code).toBe('beyond-length');
    expect(
      build(samplePaths, { ...defaults, machine: { ...machine, areaLength: 55 } }).problem,
    ).toBeUndefined();
  });
  test('a sheet cannot raise the limit along the roll', () => {
    const machine = { ...defaults.machine, areaLength: 9000 };
    expect(codeOf(() => encodeMove([0, 5001], machine))).toBe('beyond-length');
  });
  test('NaN and infinite coordinates', () => {
    expect(
      codeOf(() =>
        encode(
          [
            [
              [0, 0],
              [Number.NaN, 1],
            ],
          ],
          defaults,
        ),
      ),
    ).toBe('invalid-number');
    expect(
      codeOf(() =>
        encode(
          [
            [
              [0, 0],
              [1, Number.POSITIVE_INFINITY],
            ],
          ],
          defaults,
        ),
      ),
    ).toBe('invalid-number');
    const machine = { ...defaults.machine, unitX: 0 };
    expect(
      codeOf(() =>
        encode(
          [
            [
              [0, 0],
              [1, 1],
            ],
          ],
          { ...defaults, machine },
        ),
      ),
    ).toBe('invalid-number');
  });
  test('jog moves follow the same limits', () => {
    expect(codeOf(() => encodeMove([-1, 0], defaults.machine))).toBe('before-origin');
    expect(codeOf(() => encodeMove([631, 0], defaults.machine))).toBe('beyond-width');
  });
  test('custom init text cannot move the head', () => {
    for (const init of ['IN;PU-100,0;', 'PD5000,5000;', 'IN;PR10,10;', 'hello']) {
      const machine = { ...defaults.machine, init };
      expect(
        codeOf(() =>
          encode(
            [
              [
                [0, 0],
                [1, 1],
              ],
            ],
            { ...defaults, machine },
          ),
        ),
        init,
      ).toBe('unsafe-init');
      expect(
        codeOf(() => encodeMove([0, 0], machine)),
        init,
      ).toBe('unsafe-init');
    }
  });
  test('zero is written without a minus sign', () => {
    expect(
      text(
        encode(
          [
            [
              [-0.001, 0],
              [1, 1],
            ],
          ],
          defaults,
        ),
      ),
    ).toBe('IN;PU0,0;PU0,0;PD40,40;PU;PU0,0;');
  });
});

test('jog: left arrow is HPGL Y, up arrow is HPGL X', () => {
  expect(text(encodeMove([10, 0], defaults.machine))).toBe('IN;PU0,400;');
  expect(text(encodeMove([0, 10], defaults.machine))).toBe('IN;PU400,0;');
  expect(text(encodeMove([1, 2], { ...defaults.machine, language: 'dmpl' }))).toBe(';:H A L0 EC1 U U80,40 ');
});

test('only the init command is marked, so it can be sent once per connection', () => {
  const init = build(samplePaths, defaults).commands.filter((c) => c.init);
  expect(init.map((c) => c.text)).toEqual(['IN;']);
});

test('framing keeps the blade up', () => {
  const job = build(samplePaths, defaults);
  const out = text(encode([frameToolpath(job.paths)], { ...defaults, penUp: true }));
  expect(out).not.toContain('PD');
  expect(out).toContain('PU200,200;PU200,3888;PU2000,3888;PU2000,200;PU200,200;');
});

describe('weeding box', () => {
  const lined = { ...defaults, weedBox: true };
  const around = (o: Options) => bounds([build(samplePaths, o).paths.at(-1)!]);
  test('goes around everything at the distance between stickers, and is cut last', () => {
    const plain = build(samplePaths, { ...defaults, copies: 3 });
    const job = build(samplePaths, { ...lined, copies: 3 });
    expect(job.paths.slice(0, -1)).toEqual(plain.paths);
    const b = bounds(plain.paths);
    expect(bounds([job.paths.at(-1)!])).toEqual({ x: b.x - 3, y: b.y - 3, w: b.w + 6, h: b.h + 6 });
    expect(job.problem).toBeUndefined();
    expect(job.shapeCount).toBe(plain.shapeCount + 1);
  });
  test('comes closer rather than leave the material', () => {
    const narrow = {
      ...lined,
      margin: 2,
      machine: { ...defaults.machine, areaWidth: 95, areaLength: 48 },
    };
    expect(build(samplePaths, narrow).problem).toBeUndefined();
    const { x, y, w, h } = around(narrow);
    expect([x, y]).toEqual([0.25, 0.25]);
    expect(x + w).toBeCloseTo(94.75, 9);
    expect(y + h).toBeCloseTo(47.75, 9);
  });
  test('does not hide that the design itself is too large', () => {
    const small = { ...lined, machine: { ...defaults.machine, areaWidth: 60 } };
    expect(build(samplePaths, small).problem?.code).toBe('beyond-width');
  });
});

describe('calibration', () => {
  test('the test box is 15 cm, with a letter F inside to tell its directions', () => {
    const [f, square] = testBox();
    expect(bounds([square!])).toEqual({ x: 5, y: 5, w: 150, h: 150 });
    const { x, y, w, h } = bounds([f!]);
    expect([w, h]).toEqual([20, 30]);
    expect(Math.min(x, y)).toBeGreaterThan(5);
  });
  test('a machine with other steps cuts the right size afterwards', () => {
    // 39.45 steps per mm, while 40 are sent for each mm.
    const measured = (150 * 40) / 39.45;
    expect(calibrate(40, 150, measured)).toBeCloseTo(39.45, 3);
    expect(calibrate(40, 150, 150)).toBe(40);
  });
});

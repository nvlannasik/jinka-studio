import type { Point } from './geometry';

/** The only module that knows machine units and command syntax. */
export interface Machine {
  unitX: number;
  unitY: number;
  /** HPGL axis that feeds the roll. 'x' is proven on the Jinka 721. */
  feedAxis: 'x' | 'y';
  language: 'hpgl' | 'dmpl';
  init: string;
  areaWidth: number;
  /** End of the material along the roll, in mm from the machine origin. Absent for a roll. */
  areaLength?: number;
}
export interface Control {
  /** mm/s */
  speed: number;
  /** gram */
  force: number;
  /** mm/s per VS unit: 1 or 10. */
  speedUnit: number;
}
export interface EncodeOptions {
  machine: Machine;
  origin: Point;
  control?: Control | undefined;
  penUp?: boolean | undefined;
}
export interface Command {
  text: string;
  /** Head travel, used to pace the data stream. */
  mm: number;
  /** Sent once per connection: IN may reset the zero point. */
  init?: true;
}
export type EncodeProblem =
  'before-origin' | 'beyond-width' | 'beyond-length' | 'invalid-number' | 'unsafe-init';

export class EncodeError extends Error {
  constructor(
    readonly code: EncodeProblem,
    /** Offending position in mm, when there is one. */
    readonly mm?: number,
  ) {
    super(mm === undefined ? code : `${code} (${mm} mm)`);
  }
}

/** v1 limited jogging to 5 m along the roll; here cutting has the same limit. */
export const MAX_FEED_MM = 5000;

// Free text from the settings reaches the machine, so only commands that cannot move the head are allowed.
const SAFE_INIT = /^(?:(?:IN|DF|PA|SP\d*|VS\d+|FS\d+);)*$/;
const DMPL_INIT = ';:H A L0 EC1 U ';

function initCommands(m: Machine): Command[] {
  if (m.language === 'dmpl') return [{ text: DMPL_INIT, mm: 0, init: true }];
  if (!SAFE_INIT.test(m.init)) throw new EncodeError('unsafe-init');
  return m.init ? [{ text: m.init, mm: 0, init: true }] : [];
}

/** Millimetres to checked machine units. Throws instead of clamping: a clamped point bends the cut. */
function toUnits(across: number, along: number, m: Machine): Point {
  const feedIsX = m.feedAxis === 'x';
  const convert = (mm: number, scale: number, limit: number, tooFar: EncodeProblem) => {
    const units = Math.round(mm * scale);
    if (!Number.isFinite(units) || !(scale > 0) || !(limit > 0)) throw new EncodeError('invalid-number');
    if (units < 0) throw new EncodeError('before-origin', mm);
    if (units > Math.round(limit * scale)) throw new EncodeError(tooFar, mm);
    return units + 0; // turns -0 into 0
  };
  const a = convert(across, feedIsX ? m.unitY : m.unitX, m.areaWidth, 'beyond-width');
  const f = convert(
    along,
    feedIsX ? m.unitX : m.unitY,
    Math.min(MAX_FEED_MM, m.areaLength ?? MAX_FEED_MM),
    'beyond-length',
  );
  return feedIsX ? [f, a] : [a, f];
}

const clamp = (value: number, min: number, max: number) => {
  if (!Number.isFinite(value)) throw new EncodeError('invalid-number');
  return Math.min(max, Math.max(min, value));
};

/** Ends every shape, and a job that is stopped halfway. */
export const liftBlade = ({ language }: Machine): Command => ({
  text: language === 'dmpl' ? 'U ' : 'PU;',
  mm: 0,
});

/** Encodes blade paths given as [across, along] mm from `origin`. Throws EncodeError; never returns a partial job. */
export function encode(toolpaths: Point[][], o: EncodeOptions): Command[] {
  const m = o.machine;
  const dmpl = m.language === 'dmpl';
  const maxAlong =
    m.feedAxis === 'x' ? 0 : toolpaths.reduce((max, t) => t.reduce((n, p) => Math.max(n, p[1]), max), 0);
  const map = ([across, along]: Point) =>
    toUnits(across + o.origin[0], (m.feedAxis === 'x' ? along : maxAlong - along) + o.origin[1], m);

  const commands = initCommands(m);
  if (!dmpl && o.control && !o.penUp) {
    const speed = clamp(o.control.speed, 10, 800) / clamp(o.control.speedUnit, 1, 10);
    commands.push(
      { text: `VS${Math.max(1, Math.round(speed))};`, mm: 0 },
      { text: `FS${Math.round(clamp(o.control.force, 10, 500))};`, mm: 0 },
    );
  }

  const start = toUnits(o.origin[0], o.origin[1], m);
  let last = start;
  const move = (pen: 'U' | 'D', to: Point) => {
    commands.push({
      text: dmpl ? `${pen}${to[0]},${to[1]} ` : `P${pen}${to[0]},${to[1]};`,
      mm: Math.hypot((to[0] - last[0]) / m.unitX, (to[1] - last[1]) / m.unitY),
    });
    last = to;
  };

  move('U', start);
  for (const path of toolpaths) {
    path.forEach((point, i) => {
      const to = map(point);
      if (i === 0) move('U', to);
      else if (to[0] !== last[0] || to[1] !== last[1]) move(o.penUp ? 'U' : 'D', to);
    });
    commands.push(liftBlade(m));
  }
  move('U', start);
  return commands;
}

/** Moves the raised blade to a position in mm from the machine origin. */
export function encodeMove(to: Point, machine: Machine): Command[] {
  const [x, y] = toUnits(to[0], to[1], machine);
  const text = machine.language === 'dmpl' ? `U${x},${y} ` : `PU${x},${y};`;
  return [...initCommands(machine), { text, mm: 0 }];
}

/** Contents of a .plt file. */
export const toPlt = (commands: Command[]) => commands.map((c) => c.text).join('');

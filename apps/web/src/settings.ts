import { type JobOptions, type Machine, type Matrix, type Point, suggestClamps } from '@jinka/core';
import type { Pacing } from '@jinka/transport';
import type { Language, Text } from './i18n';

export type LengthUnit = 'mm' | 'cm';

/** Read on the ruler of this machine (docs/HARDWARE.md): the blade goes from 9.5 cm to 69 cm. */
export const RULER_ZERO_MM = 95;
export const RULER_END_MM = 690;
/** Between the two rollers. Read on the ruler: from 36 to 37 cm. */
export const ROLLER_GAP = { at: 365, width: 10 };
/** On both sides of the gap the rollers have no texture for this long, so they may not grip there. */
export const ROLLER_SMOOTH_MM = 10;
/** Where no clamp should press. */
export const NO_GRIP = { at: ROLLER_GAP.at, width: ROLLER_GAP.width + 2 * ROLLER_SMOOTH_MM };
export const CLAMP_WIDTH_MM = 30;
/** From the blade back to where the clamps press on the rollers. Measured as 1 to 1.1 cm. */
export const ROLLER_BEHIND_MM = 11;
/** The end of a sheet that may be past the rollers while it is cut. A little more, for a sheet that lies askew. */
export const LOOSE_MM = 15;

/** Name, width across the machine and length along the feed. Rolls have no length. */
export const MATERIALS: readonly (readonly [name: Text, width: number, length?: number])[] = [
  ['Gulungan selebar mesin', RULER_END_MM - RULER_ZERO_MM],
  ['Gulungan 50 cm', 500],
  ['Gulungan 45 cm', 450],
  ['Gulungan 30 cm', 300],
  ...(
    [
      ['A6 tegak', 'A6 rebah', 105, 148],
      ['A5 tegak', 'A5 rebah', 148, 210],
      ['A4 tegak', 'A4 rebah', 210, 297],
      ['F4 tegak', 'F4 rebah', 215, 330],
      ['A3 tegak', 'A3 rebah', 297, 420],
      ['A3+ tegak', 'A3+ rebah', 329, 483],
      ['A2 tegak', 'A2 rebah', 420, 594],
    ] as const
  ).flatMap(([portrait, landscape, short, long]) => [
    [portrait, short, long] as const,
    [landscape, long, short] as const,
  ]),
];

export const KINDS = [
  ['vinyl', 'Vinyl'],
  ['print', 'Stiker hasil print'],
  ['polyflex', 'Polyflex'],
] as const;
export type Kind = (typeof KINDS)[number][0];
/** What is set again for another kind of material. No values are suggested: they come from test cuts. */
interface Preset {
  panelSpeed: number;
  panelForce: number;
  offset: number;
  overcut: number;
  controlOn: boolean;
  speed: number;
  force: number;
}

/** Kept between visits. */
export const DEFAULT_SETTINGS = {
  kind: 'vinyl' as Kind,
  /** What was last used for the other kinds. */
  presets: {} as Partial<Record<Kind, Preset>>,
  weedBox: false,
  /** Print first, then cut around the print. */
  printCut: false,
  /** The marks are on the sheet already, because part of it was cut before. */
  hasMarks: false,
  /** How far color goes on past a cut line, so a small error shows no white edge. */
  bleed: 1,
  /** Also prints the marks on a sheet that is not going to be cut now. */
  printMarks: false,
  gap: 3,
  margin: 5,
  offset: 0.25,
  overcut: 1,
  /** Counted from where cutting starts. */
  materialWidth: RULER_END_MM - RULER_ZERO_MM,
  /** A sheet has an end, a roll does not. */
  isSheet: false,
  materialLength: 297,
  /** Where the blade was on the machine ruler when Origin was set. */
  originRuler: RULER_ZERO_MM,
  controlOn: false,
  speed: 100,
  force: 60,
  speedUnit: 1,
  jogStep: 10,
  /** Only for display. Every stored length is in mm. */
  displayUnit: 'cm' as LengthUnit,
  uiLanguage: 'id' as Language,
  frontView: true,
  theme: 'auto' as 'auto' | 'light' | 'dark',
  link: 'usb' as 'usb' | 'serial' | 'simulator',
  language: 'hpgl' as Machine['language'],
  baudRate: 9600,
  flowControl: 'hardware' as FlowControlType,
  serialSignal: false,
  panelSpeed: 100,
  /** Only a note for the user. 0 while it is not known. */
  panelForce: 0,
  maxAhead: 1024,
  pacing: true,
  /** Measured on this machine (docs/HARDWARE.md). v1 used 40, which cut 1.3% too large. */
  unitX: 39.474,
  unitY: 39.474,
  feedAxis: 'x' as Machine['feedAxis'],
  init: 'IN;',
};
export type Settings = typeof DEFAULT_SETTINGS;
export type Change<T> = (change: Partial<T>) => void;

const KEY = 'jinka-studio';

/** The defaults, with every saved value that has the right type. */
function known<T extends object>(defaults: T, saved: Record<string, unknown>): T {
  const valid = Object.entries(defaults).filter(([key, value]) => typeof saved[key] === typeof value);
  return { ...defaults, ...Object.fromEntries(valid.map(([key]) => [key, saved[key]])) };
}

const presetOf = (s: Preset): Preset => {
  const { panelSpeed, panelForce, offset, overcut, controlOn, speed, force } = s;
  return { panelSpeed, panelForce, offset, overcut, controlOn, speed, force };
};

/** Remembers what was used for the current kind, and brings back what was used for the other one. */
export const changeKind = (s: Settings, kind: Kind): Partial<Settings> => ({
  kind,
  presets: { ...s.presets, [s.kind]: presetOf(s) },
  // The force of another material would be a guess, so it is asked again.
  ...(s.presets[kind] ?? { panelForce: 0 }),
});

export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    const settings = known(DEFAULT_SETTINGS, saved);
    const presets = KINDS.flatMap(([kind]) => {
      const preset = saved.presets?.[kind];
      return preset ? [[kind, known(presetOf(DEFAULT_SETTINGS), preset)]] : [];
    });
    return { ...settings, presets: Object.fromEntries(presets) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private mode or full storage: settings then last until the page closes.
  }
}

/** The part of a sheet that the rollers hold while it is cut. */
export const heldLengthOf = (s: Settings) => s.materialLength - LOOSE_MM;

/** Room for objects between the margins, for `pack`. */
export const roomToPack = (s: Settings, origin: Point) => ({
  gap: s.gap,
  width: (isPrintCut(s) ? s.materialWidth : Math.min(s.materialWidth, reachOf(s) - origin[0])) - 2 * s.margin,
  /** The blade offset and the weeding box come on top of the objects. */
  length: heldLengthOf(s) - s.margin - Math.max(s.margin, s.offset + (s.weedBox ? s.gap : 0)),
});

/** Only on sheets. With the other feed axis the encoder turns the design around, away from its print. */
export const canPrintCut = (s: Settings) => s.isSheet && s.feedAxis === 'x';
export const hasPrintedMarks = (s: Settings) => isPrintCut(s) || (s.isSheet && s.printMarks);
export const isPrintCut = (s: Settings) => s.printCut && canPrintCut(s);

/** The machine origin on the ruler of the machine. */
export const originOnRuler = (s: Settings) => Math.max(RULER_ZERO_MM, s.originRuler);
/** How far the head can go from the machine origin. */
export const reachOf = (s: Settings) => RULER_END_MM - originOnRuler(s);

/** Where the clamps should press the material, in mm on the ruler of the machine. */
export function clampsFor(s: Settings, origin: Point) {
  const from = originOnRuler(s) + origin[0];
  return suggestClamps(from, Math.min(from + s.materialWidth, RULER_END_MM), NO_GRIP, CLAMP_WIDTH_MM);
}

export const toMachine = (s: Settings): Machine => ({
  unitX: s.unitX,
  unitY: s.unitY,
  feedAxis: s.feedAxis,
  language: s.language,
  init: s.init.trim(),
  areaWidth: reachOf(s),
});

export const toJobOptions = (
  s: Settings,
  { mirror, copies }: Pick<JobOptions, 'mirror' | 'copies'>,
  origin: Point,
  /** How the printed sheet lies in the machine, once that is known. */
  matrix?: Matrix,
): JobOptions => ({
  mirror,
  copies,
  gap: s.gap,
  margin: s.margin,
  offset: s.offset,
  overcut: s.overcut,
  weedBox: s.weedBox,
  origin,
  ...(isPrintCut(s)
    ? { machine: toMachine(s), sheet: { width: s.materialWidth, length: s.materialLength, matrix } }
    : {
        // The head may move beside the material, but cutting must stay on it.
        machine: {
          ...toMachine(s),
          areaWidth: Math.min(reachOf(s), origin[0] + s.materialWidth),
          ...(s.isSheet && { areaLength: origin[1] + s.materialLength }),
        },
      }),
  control: s.controlOn ? { speed: s.speed, force: s.force, speedUnit: s.speedUnit } : undefined,
});

/** If the machine ignores VS, the panel speed is still the limit, so the buffer never overflows. */
export const toPacing = (s: Settings): Pacing => ({
  enabled: s.pacing,
  speed: s.controlOn && s.language === 'hpgl' ? Math.min(s.panelSpeed, s.speed) : s.panelSpeed,
  maxAhead: s.maxAhead,
});

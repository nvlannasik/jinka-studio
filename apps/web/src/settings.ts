import type { JobOptions, Machine, Point, Rotation } from '@jinka/core';
import type { Pacing } from '@jinka/transport';

export type LengthUnit = 'mm' | 'cm';

/** Reach of the head on this machine: from 9.5 to 69 cm on its ruler (docs/HARDWARE.md). */
export const MAX_AREA_MM = 595;

/** Kept between visits. */
export const DEFAULT_SETTINGS = {
  gap: 3,
  margin: 5,
  offset: 0.25,
  overcut: 1,
  areaWidth: MAX_AREA_MM,
  controlOn: false,
  speed: 100,
  force: 60,
  speedUnit: 1,
  jogStep: 10,
  /** Only for display. Every stored length is in mm. */
  displayUnit: 'cm' as LengthUnit,
  frontView: true,
  link: 'usb' as 'usb' | 'serial' | 'simulator',
  language: 'hpgl' as Machine['language'],
  baudRate: 9600,
  flowControl: 'hardware' as FlowControlType,
  serialSignal: false,
  panelSpeed: 100,
  maxAhead: 1024,
  pacing: true,
  unitX: 40,
  unitY: 40,
  feedAxis: 'x' as Machine['feedAxis'],
  init: 'IN;',
};
export type Settings = typeof DEFAULT_SETTINGS;
export type Change<T> = (change: Partial<T>) => void;

/** Belongs to the opened design. */
export interface Placement {
  width: number;
  height: number;
  rotate: Rotation;
  mirror: boolean;
  copies: number;
}

const KEY = 'jinka-studio';

export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    const valid = Object.entries(DEFAULT_SETTINGS).filter(
      ([key, value]) => typeof saved[key] === typeof value,
    );
    const settings: Settings = {
      ...DEFAULT_SETTINGS,
      ...Object.fromEntries(valid.map(([key]) => [key, saved[key]])),
    };
    return { ...settings, areaWidth: Math.min(settings.areaWidth, MAX_AREA_MM) };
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

export const toMachine = (s: Settings): Machine => ({
  unitX: s.unitX,
  unitY: s.unitY,
  feedAxis: s.feedAxis,
  language: s.language,
  init: s.init.trim(),
  areaWidth: s.areaWidth,
});

export const toJobOptions = (s: Settings, p: Placement, origin: Point): JobOptions => ({
  ...p,
  gap: s.gap,
  margin: s.margin,
  offset: s.offset,
  overcut: s.overcut,
  origin,
  machine: toMachine(s),
  control: s.controlOn ? { speed: s.speed, force: s.force, speedUnit: s.speedUnit } : undefined,
});

/** If the machine ignores VS, the panel speed is still the limit, so the buffer never overflows. */
export const toPacing = (s: Settings): Pacing => ({
  enabled: s.pacing,
  speed: s.controlOn && s.language === 'hpgl' ? Math.min(s.panelSpeed, s.speed) : s.panelSpeed,
  maxAhead: s.maxAhead,
});

import type { Path, Point } from '@jinka/core';
import { BUILT_IN_FONTS } from './fonts';
import { t } from './i18n';
import type { Settings } from './settings';
import type { Content, DesignObject, ImageSpec, Shape, SvgSpec, TextSpec } from './useDesign';

/** What a project remembers of the settings. The rest belongs to the machine, not to the design. */
export type Material = Pick<
  Settings,
  'materialWidth' | 'isSheet' | 'materialLength' | 'margin' | 'gap' | 'weedBox' | 'printCut' | 'hasMarks'
>;
export interface Project extends Content {
  material: Material;
  /** Fonts that are used and do not come with the app. */
  fonts: { id: string; name: string; data: Uint8Array }[];
}

const VERSION = 1;

export function writeProject(project: Project): string {
  const fonts = project.fonts.map((font) => ({ ...font, data: toBase64(font.data) }));
  const objects = project.objects.map((o) =>
    o.image ? { ...o, image: { ...o.image, data: toBase64(o.image.data) } } : o,
  );
  return JSON.stringify({ app: 'jinka-studio', version: VERSION, ...project, objects, fonts });
}

export function readProject(text: string): Project {
  let file: Raw = {};
  try {
    file = Object(JSON.parse(text));
  } catch {
    // Refused below, like any other file that is not a project.
  }
  if (file.app !== 'jinka-studio') throw new Error(t('File ini bukan proyek Jinka Studio.'));
  if (Number(file.version) > VERSION)
    throw new Error(t('Proyek ini dibuat dengan versi app yang lebih baru. Perbarui app, lalu buka lagi.'));
  return parseProject(file);
}

type Raw = Record<string, unknown>;

/** Checks everything, because a file can come from anywhere. Unknown fields are left out. */
export function parseProject(raw: unknown): Project {
  const p = object(raw);
  const fonts = list(p.fonts).map((value) => {
    const f = object(value);
    return { id: string(f.id), name: string(f.name), data: bytes(f.data) };
  });
  const fontIds = new Set([...BUILT_IN_FONTS, ...fonts].map((f) => f.id));
  const m = object(p.material);
  return {
    objects: list(p.objects).map((value) => parseObject(object(value), fontIds)),
    mirror: boolean(p.mirror),
    copies: check(number(p.copies, 1, 500), Number.isInteger),
    material: {
      materialWidth: number(m.materialWidth, 10, 5000),
      isSheet: boolean(m.isSheet),
      materialLength: number(m.materialLength, 10, 5000),
      margin: number(m.margin, 0, 500),
      gap: number(m.gap, 0, 500),
      // Not in projects from before this existed.
      weedBox: boolean(m.weedBox ?? false),
      printCut: boolean(m.printCut ?? false),
      hasMarks: boolean(m.hasMarks ?? false),
    },
    fonts,
  };
}

function parseObject(o: Raw, fontIds: Set<string>): DesignObject {
  return {
    id: number(o.id),
    file: string(o.file),
    notes: list(o.notes).map(string),
    paths: list(o.paths).map(parsePath),
    box: parseBox(object(o.box)),
    width: number(o.width, 0.1),
    height: number(o.height, 0.1),
    rotate: check(number(o.rotate, 0), (degrees) => degrees < 360),
    across: number(o.across, 0),
    along: number(o.along, 0),
    ...(o.group !== undefined && { group: number(o.group) }),
    ...(o.printOnly !== undefined && { printOnly: boolean(o.printOnly) }),
    ...(o.hidden !== undefined && { hidden: boolean(o.hidden) }),
    ...(o.fill !== undefined && { fill: color(o.fill) }),
    ...(o.backing !== undefined && { backing: color(o.backing) }),
    ...(o.letters !== undefined && { letters: list(o.letters).map(parsePath) }),
    ...(o.text !== undefined && { text: parseText(object(o.text), fontIds) }),
    ...(o.svg !== undefined && { svg: parseSvg(object(o.svg)) }),
    ...(o.shape !== undefined && { shape: parseShape(object(o.shape)) }),
    ...(o.image !== undefined && { image: parseImage(object(o.image)) }),
  };
}

function parseText(text: Raw, fontIds: Set<string>): { spec: TextSpec; scale: number } {
  const s = object(text.spec);
  return {
    scale: check(number(text.scale, 0), (n) => n > 0),
    spec: {
      text: string(s.text),
      fontId: check(string(s.fontId), (id) => fontIds.has(id)),
      letterSpacing: number(s.letterSpacing, -0.5, 2),
      lineHeight: number(s.lineHeight, 0.2, 5),
      align: oneOf(s.align, ['left', 'center', 'right']),
      weld: boolean(s.weld),
      // Not in projects from before this existed.
      cut: oneOf(s.cut ?? 'text', ['text', 'both', 'outline']),
      outline: number(s.outline ?? 0, 0, 1000),
    },
  };
}

const parseBox = (box: Raw) => ({
  x: number(box.x),
  y: number(box.y),
  w: number(box.w, 0),
  h: number(box.h, 0),
});

function parseSvg(svg: Raw): SvgSpec {
  const art = object(svg.art);
  const region = parseBox(object(art.region));
  return {
    // Not trusted: `svgPicture.ts` cleans it each time it is loaded.
    art: { source: string(art.source), region: check(region, ({ w, h }) => w > 0 && h > 0) },
    lines: list(svg.lines).map(parsePath),
    cut: oneOf(svg.cut, ['all', 'outline']),
    distance: number(svg.distance, 0),
    isColored: boolean(svg.isColored),
  };
}

const parseShape = (shape: Raw): Shape => ({
  kind: oneOf(shape.kind, ['box', 'ellipse']),
  radius: number(shape.radius, 0, 5000),
  isLocked: boolean(shape.isLocked),
});

const parseImage = (image: Raw): ImageSpec => ({
  data: bytes(image.data),
  mode: oneOf(image.mode, ['alpha', 'dark', 'background']),
  sensitivity: number(image.sensitivity, 0.01, 0.99),
  scale: check(number(image.scale, 0), (n) => n > 0),
  distance: number(image.distance, 0, 50),
  speck: number(image.speck, 0, 50),
  fillHoles: boolean(image.fillHoles),
});

function parsePath(value: unknown): Path {
  const path = object(value);
  const pts = list(path.pts).map((q): Point => {
    const [x, y] = list(q);
    return [number(x), number(y)];
  });
  return { closed: boolean(path.closed), pts: check(pts, () => pts.length > 0) };
}

function check<T>(value: T, isValid: (value: T) => boolean): T {
  if (!isValid(value)) throw new Error(t('File proyek ini rusak dan tidak bisa dibuka.'));
  return value;
}
const number = (value: unknown, min = -1e6, max = 1e6) =>
  check(value as number, (n) => typeof n === 'number' && n >= min && n <= max);
const string = (value: unknown) => check(value as string, (s) => typeof s === 'string');
const color = (value: unknown) => check(string(value), (s) => /^#[0-9a-f]{6}$/.test(s));
const boolean = (value: unknown) => check(value as boolean, (b) => typeof b === 'boolean');
const list = (value: unknown) => check(value as unknown[], Array.isArray);
const object = (value: unknown) =>
  check(value as Raw, (o) => typeof o === 'object' && o !== null && !Array.isArray(o));
const oneOf = <T>(value: unknown, options: T[]) => check(value as T, (v) => options.includes(v));

/** Bytes in the browser copy, text in a file. */
const bytes = (value: unknown) => (value instanceof Uint8Array ? value : fromBase64(string(value)));

function toBase64(data: Uint8Array): string {
  let binary = '';
  // In parts, because a function takes a limited number of arguments.
  for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192));
  return btoa(binary);
}
function fromBase64(text: string): Uint8Array {
  let binary = '';
  try {
    binary = atob(text);
  } catch {
    check(text, () => false);
  }
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

import {
  type Box,
  bounds,
  type Corner,
  findSpot,
  footprint,
  type LayoutItem,
  mirrorItems,
  type PackOptions,
  type Path,
  pack,
  type TraceMode,
  type TraceOptions,
} from '@jinka/core';
import type { TextFont, TextOptions } from '@jinka/text';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BUILT_IN_FONTS, type FontChoice } from './fonts';
import { amend, commit, redo, start, undo } from './history';
import { outlineImage, readImage } from './pictures';

export interface TextSpec extends TextOptions {
  fontId: string;
}
/** `scale` and all lengths are in real mm, so the outline keeps its distance when the object is resized. */
export interface ImageSpec extends TraceOptions {
  /** The image file as it was opened. */
  data: Uint8Array;
  mode: TraceMode;
  sensitivity: number;
}
interface Outlines {
  paths: Path[];
  notes: string[];
}
/** An SVG file, an image or a text. Without paths (an empty text) it is not cut. */
export interface DesignObject extends LayoutItem, Outlines {
  id: number;
  /** File name of an SVG or an image. */
  file: string;
  box: Box;
  /** The letter size stays the same while the text is edited, so width and height follow from the scale. */
  text?: { spec: TextSpec; scale: number };
  image?: ImageSpec;
}

/** What undo and redo go back and forth through. */
export interface Content {
  objects: DesignObject[];
  mirror: boolean;
  copies: number;
}

const NEW_TEXT: TextSpec = {
  text: 'Nama',
  fontId: BUILT_IN_FONTS[0]!.id,
  letterSpacing: 0,
  lineHeight: 1.2,
  align: 'center',
  weld: true,
};

const EMPTY: Content = { objects: [], mirror: false, copies: 1 };

const round1 = (n: number) => Math.max(0.1, Math.round((n || 1) * 10) / 10);
const sizeOf = (box: Box, scale = 1) => ({ width: round1(box.w * scale), height: round1(box.h * scale) });

const tenth = (n: number) => Math.round(n * 10) / 10;

/** One measure is given, the other follows. */
function resized(
  { box, text, image }: DesignObject,
  side: 'width' | 'height',
  mm: number,
): Partial<DesignObject> {
  const { w, h } = box;
  if (text) {
    const scale = mm / (side === 'width' ? w : h);
    return { ...sizeOf(box, scale), text: { ...text, scale } };
  }
  if (image) {
    // Only the image grows, not the distance to the cut line. The lines themselves follow a moment later.
    const around = 2 * image.distance;
    const k = Math.max(0.01, (mm - around) / ((side === 'width' ? w : h) - around));
    const grown = (from: number, size: number) => [
      (from + image.distance) * k - image.distance,
      (size - around) * k + around,
    ];
    const [[x, newW], [y, newH]] = [grown(box.x, w), grown(box.y, h)] as [[number, number], [number, number]];
    const larger = { x, y, w: newW, h: newH };
    return { box: larger, ...sizeOf(larger), image: { ...image, scale: image.scale * k } };
  }
  if (w <= 0 || h <= 0) return { [side]: mm };
  return side === 'width'
    ? { width: mm, height: round1((mm * h) / w) }
    : { height: mm, width: round1((mm * w) / h) };
}

export const nameOf = (o: DesignObject) =>
  o.text ? o.text.spec.text.trim().split('\n')[0] || 'Teks kosong' : o.file;

const loaded = new WeakMap<FontChoice, TextFont>();
async function outline(spec: TextSpec, choice: FontChoice): Promise<Outlines> {
  // The font engine is only loaded once there is text.
  const { loadFont, textToPaths } = await import('@jinka/text');
  const font = loaded.get(choice) ?? loadFont(await choice.load());
  loaded.set(choice, font);
  const { paths, missing } = textToPaths(font, spec);
  return { paths, notes: missing.length ? [`Font ini tidak punya huruf: ${missing.join(' ')}`] : [] };
}

/** Everything that is cut together. */
export function useDesign(onError: (e: unknown) => void) {
  const [history, setHistory] = useState(() => start(EMPTY));
  const { objects, mirror, copies } = history.present;
  const [selection, setSelection] = useState({ id: 0, isNew: false });
  const [fonts, setFonts] = useState(BUILT_IN_FONTS);
  const lastId = useRef(0);
  const outlined = useRef(new WeakSet<TextSpec | ImageSpec>());
  const report = useRef(onError);
  report.current = onError;

  /** Steps with the same key that follow each other quickly are undone together. */
  const step = useCallback((update: (c: Content) => Content, key?: string) => {
    const now = Date.now();
    setHistory((h) => commit(h, update(h.present), key, now));
  }, []);
  const change = (id: number, what: string, update: (o: DesignObject) => Partial<DesignObject>) =>
    step(
      (c) => ({ ...c, objects: c.objects.map((o) => (o.id === id ? { ...o, ...update(o) } : o)) }),
      `${what} ${id}`,
    );

  // Redraws a text or an image after its spec changed, in every step that has this spec. Otherwise undo could bring
  // back a text with the outlines of another one.
  useEffect(() => {
    for (const { text, image } of objects) {
      const spec = text?.spec ?? image;
      if (!spec || outlined.current.has(spec)) continue;
      outlined.current.add(spec);
      const outlining =
        'data' in spec ? outlineImage(spec) : outline(spec, fonts.find((f) => f.id === spec.fontId)!);
      outlining.then(
        (outlines) => {
          const redrawn = (o: DesignObject): DesignObject => {
            if ((o.text?.spec ?? o.image) !== spec) return o;
            if (!outlines.paths.length) return { ...o, ...outlines };
            const box = bounds(outlines.paths);
            return { ...o, ...outlines, box, ...sizeOf(box, o.text?.scale) };
          };
          setHistory((h) => amend(h, (c) => ({ ...c, objects: c.objects.map(redrawn) })));
        },
        (e) => report.current(e),
      );
    }
  }, [objects, fonts]);

  function add(
    outlines: Outlines,
    content: Pick<DesignObject, 'file' | 'text' | 'image'>,
    gap: number,
    availableWidth: number,
  ) {
    const id = ++lastId.current;
    const box = bounds(outlines.paths);
    const size = { ...sizeOf(box), rotate: 0 as const };
    step((c) => {
      const spot = findSpot(c.objects, size, gap, availableWidth);
      return { ...c, objects: [...c.objects, { ...outlines, ...content, ...size, ...spot, id, box }] };
    });
    setSelection({ id, isNew: true });
  }

  const selected = objects.find((o) => o.id === selection.id) ?? objects.at(-1) ?? null;
  return {
    objects,
    selected,
    /** Just added, so typing should work right away. */
    isNew: selection.isNew,
    fonts,
    mirror,
    copies,
    setCopies: (copies: number) => step((c) => ({ ...c, copies }), 'copies'),
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undo: useCallback(() => setHistory(undo), []),
    redo: useCallback(() => setHistory(redo), []),
    clear: () => step(() => EMPTY),

    addSvg: (file: string, outlines: Outlines, gap: number, availableWidth: number) =>
      add(outlines, { file }, gap, availableWidth),
    async addImage(file: string, data: Uint8Array, gap: number, availableWidth: number) {
      const image = await readImage(data);
      outlined.current.add(image);
      add(await outlineImage(image), { file, image }, gap, availableWidth);
    },
    async addText(gap: number, availableWidth: number) {
      const spec = { ...NEW_TEXT };
      outlined.current.add(spec);
      add(
        await outline(spec, BUILT_IN_FONTS[0]!),
        { file: '', text: { spec, scale: 1 } },
        gap,
        availableWidth,
      );
    },
    /** Placed beside the design, because objects on top of each other would be cut twice. */
    duplicate(from: DesignObject, gap: number, availableWidth: number) {
      const id = ++lastId.current;
      step((c) => ({
        ...c,
        objects: [...c.objects, { ...from, id, ...findSpot(c.objects, from, gap, availableWidth) }],
      }));
      setSelection({ id, isNew: false });
    },
    remove: (id: number) => step((c) => ({ ...c, objects: c.objects.filter((o) => o.id !== id) })),
    select: useCallback((id: number) => setSelection({ id, isNew: false }), []),
    /** `key` tells one drag from the next. */
    place: useCallback(
      (id: number, to: Partial<Pick<LayoutItem, 'across' | 'along' | 'rotate'>>, key = `place ${id}`) =>
        step((c) => {
          const o = c.objects.find((one) => one.id === id);
          if (!o || Object.entries(to).every(([name, value]) => o[name as keyof typeof to] === value))
            return c;
          return { ...c, objects: c.objects.map((one) => (one === o ? { ...o, ...to } : one)) };
        }, key),
      [step],
    ),
    /** Changes one measure; the other follows, so an object is never stretched. */
    resize: (id: number, side: 'width' | 'height', mm: number) =>
      change(id, 'size', (o) => resized(o, side, mm)),
    /** `from` is the object as it was when the drag began, so rounding does not add up. */
    resizeCorner: useCallback(
      (from: DesignObject, corner: Corner, scale: number, key: string) =>
        step((c) => {
          const side = from.width >= from.height ? 'width' : 'height';
          const larger = { ...from, ...resized(from, side, round1(from[side] * scale)) };
          const [old, now] = [footprint(from), footprint(larger)];
          // The opposite corner stays where it was.
          const across = corner.x ? old.x : Math.max(0, tenth(old.x + old.w - now.w));
          const along = corner.y ? old.y : Math.max(0, tenth(old.y + old.h - now.h));
          return {
            ...c,
            objects: c.objects.map((o) => (o.id === from.id ? { ...larger, across, along } : o)),
          };
        }, key),
      [step],
    ),
    changeText: (id: number, to: Partial<TextSpec>) =>
      change(id, 'text', ({ text }) => ({ text: text && { ...text, spec: { ...text.spec, ...to } } })),
    changeImage: (id: number, to: Partial<Omit<ImageSpec, 'data' | 'scale'>>) =>
      change(id, 'image', ({ image, box }) => {
        if (!image) return {};
        const more = (to.distance ?? image.distance) - image.distance;
        const larger = { x: box.x - more, y: box.y - more, w: box.w + 2 * more, h: box.h + 2 * more };
        return { image: { ...image, ...to }, box: larger, ...sizeOf(larger) };
      }),
    /** A font with the same id is replaced. */
    addFonts: (added: FontChoice[]) =>
      setFonts((all) => [...all.filter((f) => !added.some((a) => a.id === f.id)), ...added]),
    /** Uses less material, or fills it. False when something does not fit. */
    pack(options: Omit<PackOptions, 'copies'>) {
      const packed = pack(
        objects.filter((o) => o.paths.length),
        { ...options, copies },
      );
      if (!packed) return false;
      const places = new Map(packed.items.map((o) => [o.id, o]));
      step((c) => ({
        ...c,
        copies: packed.copies,
        objects: c.objects.map((o) => {
          const { across, along, rotate } = places.get(o.id) ?? o;
          return { ...o, across, along, rotate };
        }),
      }));
      return true;
    },
    toggleMirror: () => step((c) => ({ ...c, mirror: !c.mirror, objects: mirrorItems(c.objects) })),
    /** Replaces the design. As a step, so opening a project by mistake can be undone. */
    load: (content: Content, isRestore = false) => {
      // Ids are only unique within a session.
      const next = { ...content, objects: content.objects.map((o) => ({ ...o, id: ++lastId.current })) };
      if (isRestore) setHistory((h) => (h.present === EMPTY && !h.past.length ? start(next) : h));
      else step(() => next);
      setSelection({ id: 0, isNew: false });
    },
  };
}
export type Design = ReturnType<typeof useDesign>;

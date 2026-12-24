import { type Box, bounds, findSpot, type LayoutItem, mirrorItems, type Path } from '@jinka/core';
import type { TextFont, TextOptions } from '@jinka/text';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BUILT_IN_FONTS, type FontChoice } from './fonts';

export interface TextSpec extends TextOptions {
  fontId: string;
}
interface Outlines {
  paths: Path[];
  notes: string[];
}
/** An SVG file or a text. Without paths (an empty text) it is not cut. */
export interface DesignObject extends LayoutItem, Outlines {
  id: number;
  /** File name of an SVG. */
  file: string;
  box: Box;
  /** The letter size stays the same while the text is edited, so width and height follow from the scale. */
  text?: { spec: TextSpec; scale: number };
}

const NEW_TEXT: TextSpec = {
  text: 'Nama',
  fontId: BUILT_IN_FONTS[0]!.id,
  letterSpacing: 0,
  lineHeight: 1.2,
  align: 'center',
  weld: true,
};

const round1 = (n: number) => Math.max(0.1, Math.round((n || 1) * 10) / 10);
const sizeOf = (box: Box, scale = 1) => ({ width: round1(box.w * scale), height: round1(box.h * scale) });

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
  const [objects, setObjects] = useState<DesignObject[]>([]);
  const [selection, setSelection] = useState({ id: 0, isNew: false });
  const [fonts, setFonts] = useState(BUILT_IN_FONTS);
  const [mirror, setMirror] = useState(false);
  const [copies, setCopies] = useState(1);
  const lastId = useRef(0);
  const outlined = useRef(new WeakSet<TextSpec>());
  const report = useRef(onError);
  report.current = onError;

  const change = (id: number, update: (o: DesignObject) => Partial<DesignObject>) =>
    setObjects((all) => all.map((o) => (o.id === id ? { ...o, ...update(o) } : o)));

  // Redraws a text after its spec changed. A result that was overtaken by a newer spec is dropped.
  useEffect(() => {
    for (const { id, text } of objects) {
      if (!text || outlined.current.has(text.spec)) continue;
      const { spec } = text;
      outlined.current.add(spec);
      outline(spec, fonts.find((f) => f.id === spec.fontId)!).then(
        (outlines) =>
          setObjects((all) =>
            all.map((o) => {
              if (o.id !== id || o.text?.spec !== spec) return o;
              if (!outlines.paths.length) return { ...o, ...outlines };
              const box = bounds(outlines.paths);
              return { ...o, ...outlines, box, ...sizeOf(box, o.text.scale) };
            }),
          ),
        (e) => report.current(e),
      );
    }
  }, [objects, fonts]);

  function add(
    outlines: Outlines,
    content: Pick<DesignObject, 'file' | 'text'>,
    gap: number,
    availableWidth: number,
  ) {
    const id = ++lastId.current;
    const box = bounds(outlines.paths);
    const size = { ...sizeOf(box), rotate: 0 as const };
    setObjects((all) => {
      const spot = findSpot(all, size, gap, availableWidth);
      return [...all, { ...outlines, ...content, ...size, ...spot, id, box }];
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
    setCopies,

    addSvg: (file: string, outlines: Outlines, gap: number, availableWidth: number) =>
      add(outlines, { file }, gap, availableWidth),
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
    remove: (id: number) => setObjects((all) => all.filter((o) => o.id !== id)),
    select: useCallback((id: number) => setSelection({ id, isNew: false }), []),
    place: useCallback(
      (id: number, to: Partial<Pick<LayoutItem, 'across' | 'along' | 'rotate'>>) =>
        setObjects((all) => all.map((o) => (o.id === id ? { ...o, ...to } : o))),
      [],
    ),
    /** Changes one measure; the other follows, so an object is never stretched. */
    resize: (id: number, side: 'width' | 'height', mm: number) =>
      change(id, ({ box, text }) => {
        const { w, h } = box;
        if (text) {
          const scale = mm / (side === 'width' ? w : h);
          return { ...sizeOf(box, scale), text: { ...text, scale } };
        }
        if (w <= 0 || h <= 0) return { [side]: mm };
        return side === 'width'
          ? { width: mm, height: round1((mm * h) / w) }
          : { height: mm, width: round1((mm * w) / h) };
      }),
    changeText: (id: number, to: Partial<TextSpec>) =>
      change(id, ({ text }) => ({ text: text && { ...text, spec: { ...text.spec, ...to } } })),
    /** A font with the same id is replaced. */
    addFonts: (added: FontChoice[]) =>
      setFonts((all) => [...all.filter((f) => !added.some((a) => a.id === f.id)), ...added]),
    toggleMirror() {
      setMirror(!mirror);
      setObjects(mirrorItems);
    },
  };
}
export type Design = ReturnType<typeof useDesign>;

import {
  alignItems,
  type Box,
  bounds,
  type Corner,
  cornerOf,
  extent,
  findSpot,
  footprint,
  frameAround,
  type LayoutItem,
  mirrorItems,
  opposite,
  outlineAround,
  type PackOptions,
  type Path,
  type Point,
  pack,
  rotateItems,
  type ShapeSpec,
  shapePaths,
  silhouette,
  type TraceMode,
  type TraceOptions,
  tidy,
  turnItems,
  unitsOf,
} from '@jinka/core';
import type { TextFont, TextOptions } from '@jinka/text';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BUILT_IN_FONTS, type FontChoice } from './fonts';
import { amend, commit, redo, start, undo } from './history';
import { type Text, t } from './i18n';
import { outlineImage, readImage } from './pictures';
import { type Art, loadArt } from './svgPicture';

export interface TextSpec extends TextOptions {
  fontId: string;
  cut: 'text' | 'both' | 'outline';
  /** From the letters to the line around them, before the text is scaled. So it grows with the text. */
  outline: number;
}
/** A drawn shape. Its corners keep their radius when it is resized. */
export interface Shape extends ShapeSpec {
  /** Whether width and height change together. */
  isLocked: boolean;
}
/** `scale` and all lengths are in real mm, so the outline keeps its distance when the object is resized. */
export interface ImageSpec extends TraceOptions {
  /** The image file as it was opened. */
  data: Uint8Array;
  mode: TraceMode;
  sensitivity: number;
}
/** Lengths are in mm at the size of the file, so the distance grows with the object. */
export interface SvgSpec {
  art: Art;
  /** Every line in the file. */
  lines: Path[];
  cut: 'all' | 'outline';
  /** From the drawing to the line around it. */
  distance: number;
  /** Printed as it is in the file. */
  isColored: boolean;
}
interface Outlines {
  paths: Path[];
  /** Of a text with a line around it, because `paths` may then be only that line. */
  letters?: Path[];
  notes: string[];
}
/** An SVG file, an image, a text or a shape. Without paths (an empty text) it is not cut. */
export interface DesignObject extends LayoutItem, Outlines {
  id: number;
  /** File name of an SVG or an image. */
  file: string;
  box: Box;
  /** The letter size stays the same while the text is edited, so width and height follow from the scale. */
  text?: { spec: TextSpec; scale: number };
  image?: ImageSpec;
  shape?: Shape;
  /** Not in SVG objects from before their colors could be printed. */
  svg?: SvgSpec;
  /** Printed inside the cut lines, as #rrggbb. Not for images, which have their own colors. */
  fill?: string | undefined;
  /** Printed between the letters or the colors of an SVG and the line around them. */
  backing?: string | undefined;
}

/** What undo and redo go back and forth through. */
export interface Content {
  objects: DesignObject[];
  mirror: boolean;
  copies: number;
}

const NEW_TEXT: Omit<TextSpec, 'text'> = {
  fontId: BUILT_IN_FONTS[0]!.id,
  letterSpacing: 0,
  lineHeight: 1.2,
  align: 'center',
  weld: true,
  cut: 'text',
  outline: 0,
};

const EMPTY: Content = { objects: [], mirror: false, copies: 1 };

const round1 = (n: number) => Math.max(0.1, Math.round((n || 1) * 10) / 10);
const sizeOf = (box: Box, scale = 1) => ({ width: round1(box.w * scale), height: round1(box.h * scale) });

/** From the size an object was made at to its real size. */
export const scaleOf = ({ box, width, height }: DesignObject) =>
  box.w > box.h ? width / box.w : height / box.h;

const drawn = (shape: Shape, width: number, height: number) => ({
  shape,
  width,
  height,
  box: { x: 0, y: 0, w: width, h: height },
  paths: shapePaths(shape, width, height),
});

/** One measure is given, the other follows. */
function resized(
  { box, text, image, shape, ...o }: DesignObject,
  side: 'width' | 'height',
  mm: number,
): Partial<DesignObject> {
  if (shape) {
    const other = side === 'width' ? 'height' : 'width';
    const size = { [side]: mm, [other]: round1((o[other] * mm) / o[side]) } as Record<typeof side, number>;
    return drawn(shape, size.width, size.height);
  }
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
  o.text
    ? o.text.spec.text.trim().split('\n')[0] || t('Teks kosong')
    : o.shape
      ? o.shape.kind === 'box'
        ? t('Kotak')
        : o.width === o.height
          ? t('Lingkaran')
          : t('Oval')
      : o.file;

/** The ids of what moves together with this object: its group, or only itself. */
export const unitOf = (objects: DesignObject[], object: DesignObject) =>
  unitsOf(objects)
    .find((unit) => unit.includes(object))!
    .map((o) => o.id);

/** Objects from another place, such as a file or a copy, must not end up in a group that is already there. */
function regroup(objects: DesignObject[], newId: () => number): DesignObject[] {
  const groups = new Map(
    unitsOf(objects).map(([first, second]) => [first!.group, second ? newId() : undefined]),
  );
  return objects.map(({ group, ...o }) => {
    const next = group === undefined ? undefined : groups.get(group);
    return { ...o, id: newId(), ...(next !== undefined && { group: next }) };
  });
}

const loaded = new WeakMap<FontChoice, TextFont>();
async function outline(spec: TextSpec, choice: FontChoice): Promise<Outlines> {
  // The font engine is only loaded once there is text.
  const { loadFont, textToPaths } = await import('@jinka/text');
  const font = loaded.get(choice) ?? loadFont(await choice.load());
  loaded.set(choice, font);
  const { paths: letters, missing } = textToPaths(font, spec);
  const around = spec.cut === 'text' || !letters.length ? [] : outlineAround(letters, spec.outline);
  const paths = spec.cut === 'outline' ? around : [...letters, ...around];
  return {
    paths,
    letters: around.length ? letters : [],
    notes: missing.length ? [`${'Font ini tidak punya huruf' satisfies Text}: ${missing.join(' ')}`] : [],
  };
}

/** Everything that is cut together. */
export function useDesign(onError: (e: unknown) => void) {
  const [history, setHistory] = useState(() => start(EMPTY));
  const { objects, mirror, copies } = history.present;
  const [selection, setSelection] = useState({ ids: [] as number[], isNew: false });
  const [fonts, setFonts] = useState(BUILT_IN_FONTS);
  const lastId = useRef(0);
  const outlined = useRef(new WeakSet<TextSpec | ImageSpec | Art>());
  const report = useRef(onError);
  report.current = onError;

  /** Steps with the same key that follow each other quickly are undone together. */
  const step = useCallback((update: (c: Content) => Content, key?: string) => {
    const now = Date.now();
    setHistory((h) => commit(h, update(h.present), key, now));
  }, []);
  const replace = useCallback(
    (changed: DesignObject[], key: string) => {
      const byId = new Map(changed.map((o) => [o.id, o]));
      step((c) => ({ ...c, objects: c.objects.map((o) => byId.get(o.id) ?? o) }), key);
    },
    [step],
  );
  const change = (id: number, what: string, update: (o: DesignObject) => Partial<DesignObject>) =>
    step(
      (c) => ({ ...c, objects: c.objects.map((o) => (o.id === id ? { ...o, ...update(o) } : o)) }),
      `${what} ${id}`,
    );

  // Redraws a text or an image after its spec changed, in every step that has this spec. Otherwise undo could bring
  // back a text with the outlines of another one.
  useEffect(() => {
    for (const { text, image, svg } of objects) {
      if (svg && !outlined.current.has(svg.art)) {
        outlined.current.add(svg.art);
        const show = () => setHistory((h) => amend(h, (c) => ({ ...c, objects: [...c.objects] })));
        loadArt(svg.art).then(show, (e) => report.current(e));
      }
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
    content: Pick<DesignObject, 'file' | 'text' | 'image' | 'shape' | 'svg'>,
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
    setSelection({ ids: [id], isNew: true });
  }

  const newId = () => ++lastId.current;
  const shown = objects.filter((o) => !o.hidden);
  const chosenIn = (all: DesignObject[]) => all.filter((o) => selection.ids.includes(o.id));
  // What is hidden is only chosen by itself, because it must not move along with others.
  const chosen = chosenIn(shown).length ? chosenIn(shown) : chosenIn(objects);
  const last = shown.at(-1);
  // Never nothing, so the settings of an object are always at hand.
  if (!chosen.length && last) chosen.push(...shown.filter((o) => unitOf(shown, last).includes(o.id)));
  const chosenIds = chosen.map((o) => o.id);
  /** Changes the chosen objects together, in one step. */
  const changeChosen = (update: (chosen: DesignObject[]) => DesignObject[]) =>
    step((c) => {
      const before = c.objects.filter((o) => chosenIds.includes(o.id));
      const after = update(before);
      const isSame = (['across', 'along', 'rotate', 'group'] as const).every((name) =>
        after.every((o, i) => o[name] === before[i]![name]),
      );
      if (isSame) return c;
      const changed = new Map(after.map((o) => [o.id, o]));
      return { ...c, objects: c.objects.map((o) => changed.get(o.id) ?? o) };
    });
  return {
    objects,
    /** All that is not hidden. */
    shown,
    /** Everything that is chosen, in the order of the list. */
    chosen,
    /** Only when a single object is chosen. */
    selected: chosen.length === 1 ? chosen[0]! : null,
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

    addSvg: (file: string, outlines: Outlines, svg: SvgSpec, gap: number, availableWidth: number) =>
      add(outlines, { file, svg }, gap, availableWidth),
    addShape(kind: Shape['kind'], radius: number, gap: number, availableWidth: number) {
      const isCircle = kind === 'ellipse';
      const shape = { kind, radius, isLocked: isCircle };
      add(
        { paths: shapePaths(shape, isCircle ? 50 : 80, 50), notes: [] },
        { file: '', shape },
        gap,
        availableWidth,
      );
    },
    async addImage(file: string, data: Uint8Array, gap: number, availableWidth: number) {
      const image = await readImage(data);
      outlined.current.add(image);
      add(await outlineImage(image), { file, image }, gap, availableWidth);
    },
    async addText(gap: number, availableWidth: number) {
      const spec = { ...NEW_TEXT, text: t('Nama') };
      outlined.current.add(spec);
      add(
        await outline(spec, BUILT_IN_FONTS[0]!),
        { file: '', text: { spec, scale: 1 } },
        gap,
        availableWidth,
      );
    },
    /** Placed beside the design, because objects on top of each other would be cut twice. */
    duplicate(from: DesignObject[], gap: number, availableWidth: number) {
      const all = extent(from);
      const copies = regroup(from, newId);
      step((c) => {
        const size = { width: all.w, height: all.h, rotate: 0 as const };
        const spot = findSpot(c.objects, size, gap, availableWidth);
        const placed = copies.map(({ hidden: _, ...o }) => ({
          ...o,
          across: tidy(o.across + spot.across - all.x),
          along: tidy(o.along + spot.along - all.y),
        }));
        return { ...c, objects: [...c.objects, ...placed] };
      });
      setSelection({ ids: copies.map((o) => o.id), isNew: false });
    },
    remove: (ids: number[]) => step((c) => ({ ...c, objects: c.objects.filter((o) => !ids.includes(o.id)) })),
    show: (id: number) =>
      step((c) => ({
        ...c,
        objects: c.objects.map(({ hidden, ...o }) => (o.id === id || !hidden ? o : { ...o, hidden })),
      })),
    /**
     * Copies of the design follow from its size, so they would move with every change. Therefore the copies of what is
     * in `repeated` become objects of their own first. `places` tells where they are.
     */
    hide(ids: number[], places: Point[], repeated: number[]) {
      const next = objects.map((o) => (ids.includes(o.id) ? { ...o, hidden: true } : o));
      const again = next.filter((o) => repeated.includes(o.id));
      const copied = places.slice(1).flatMap(([dx, dy]) =>
        regroup(again, newId).map((o) => ({
          ...o,
          across: tidy(o.across + dx),
          along: tidy(o.along + dy),
        })),
      );
      step((c) => ({ ...c, objects: [...next, ...copied], copies: 1 }));
    },
    select: useCallback((ids: number[]) => setSelection({ ids, isNew: false }), []),
    /** The members are listed together from now on, at the place of the first. */
    group() {
      const group = newId();
      step((c) => {
        const members = c.objects.filter((o) => chosenIds.includes(o.id)).map((o) => ({ ...o, group }));
        const objects = c.objects.filter((o) => !chosenIds.includes(o.id));
        objects.splice(
          c.objects.findIndex((o) => chosenIds.includes(o.id)),
          0,
          ...members,
        );
        return { ...c, objects };
      });
    },
    ungroup: () => changeChosen((all) => all.map(({ group: _, ...o }) => o)),
    /** The corner nearest to the start of the cut stays, so an object at the margin stays there. */
    setAngle: (id: number, degrees: number) => change(id, 'rotate', () => ({ rotate: degrees % 360 })),
    /** Around the middle. `from` and `key` are as for `move`. */
    rotate: useCallback(
      (from: DesignObject[], degrees: number, key: string) => replace(rotateItems(from, degrees), key),
      [replace],
    ),
    turn: () => changeChosen(turnItems),
    paint: (to: Pick<DesignObject, 'fill' | 'backing' | 'printOnly'>) =>
      step(
        (c) => ({ ...c, objects: c.objects.map((o) => (chosenIds.includes(o.id) ? { ...o, ...to } : o)) }),
        `paint ${Object.keys(to)} ${chosenIds}`,
      ),
    /** What is later in the list is printed over what is earlier. */
    stack: (to: 'front' | 'back') =>
      step((c) => {
        const moved = c.objects.filter((o) => chosenIds.includes(o.id));
        const others = c.objects.filter((o) => !chosenIds.includes(o.id));
        return { ...c, objects: to === 'front' ? [...others, ...moved] : [...moved, ...others] };
      }),
    align: (axis: 'x' | 'y', edge: 'min' | 'center' | 'max', within: Box) =>
      changeChosen((all) => alignItems(all, axis, edge, within)),
    /**
     * Brings the corner nearest to the start of the cut to a place, and all objects along. `from` is how they were
     * when the drag began, so rounding does not add up. `key` tells one drag from the next.
     */
    move: useCallback(
      (from: DesignObject[], to: { across?: number; along?: number }, key?: string) => {
        const all = extent(from);
        const [dx, dy] = [(to.across ?? all.x) - all.x, (to.along ?? all.y) - all.y];
        const places = new Map(
          from.map((o) => [o.id, { across: tidy(o.across + dx), along: tidy(o.along + dy) }]),
        );
        step(
          (c) => {
            const isSame = (o: DesignObject) => {
              const place = places.get(o.id);
              return !place || (place.across === o.across && place.along === o.along);
            };
            if (c.objects.every(isSame)) return c;
            return { ...c, objects: c.objects.map((o) => ({ ...o, ...places.get(o.id) })) };
          },
          key ?? `move ${[...places.keys()]}`,
        );
      },
      [step],
    ),
    /** Changes one measure. The other follows, so nothing is stretched, except shapes that may be. */
    resize: (id: number, side: 'width' | 'height', mm: number) =>
      change(id, 'size', (o) =>
        o.shape && !o.shape.isLocked
          ? drawn(o.shape, side === 'width' ? mm : o.width, side === 'height' ? mm : o.height)
          : resized(o, side, mm),
      ),
    /** The opposite corner stays where it was. `from` is as for `move`. */
    resizeCorner: useCallback(
      (from: DesignObject[], corner: Corner, scale: number, key: string) => {
        const all = extent(from);
        const larger = from.map((o) => {
          const side = o.width >= o.height ? 'width' : 'height';
          // Alone it gets a round size. Together that would shift the objects against each other.
          const mm = from.length === 1 ? round1(o[side] * scale) : Math.max(0.1, tidy(o[side] * scale));
          const next = { ...o, ...resized(o, side, mm) };
          // As part of a drawing the corners grow too.
          if (next.shape && from.length > 1)
            Object.assign(
              next,
              drawn({ ...next.shape, radius: tidy(next.shape.radius * scale) }, next.width, next.height),
            );
          if (from.length === 1) {
            const fixed = cornerOf(frameAround([o]), opposite(corner));
            const now = cornerOf(frameAround([{ ...next, across: 0, along: 0 }]), opposite(corner));
            return {
              ...next,
              across: Math.max(0, tidy(fixed[0] - now[0])),
              along: Math.max(0, tidy(fixed[1] - now[1])),
            };
          }
          const [old, now] = [footprint(o), footprint(next)];
          const place = (fixed: number, at: number, size: number, newSize: number) =>
            Math.max(0, tidy(fixed + (at + size / 2 - fixed) * scale - newSize / 2));
          return {
            ...next,
            across: place(corner.x ? all.x : all.x + all.w, old.x, old.w, now.w),
            along: place(corner.y ? all.y : all.y + all.h, old.y, old.h, now.h),
          };
        });
        replace(larger, key);
      },
      [replace],
    ),
    changeShape: (id: number, to: Partial<Omit<Shape, 'kind'>>) =>
      change(id, 'shape', ({ shape, width, height }) =>
        shape ? drawn({ ...shape, ...to }, width, height) : {},
      ),
    changeSvg: (id: number, to: Partial<Pick<SvgSpec, 'cut' | 'distance'>>) =>
      change(id, 'svg', (o) => {
        if (!o.svg) return {};
        const svg = { ...o.svg, ...to };
        const outline = svg.cut === 'outline' ? silhouette(svg.lines, svg.distance) : [];
        // Only loose lines and no distance: there is no edge to cut.
        const paths = outline.length ? outline : svg.lines;
        const box = bounds(paths);
        return { svg, paths, box, ...sizeOf(box, scaleOf(o)) };
      }),
    showSvgColors: (isColored: boolean) =>
      step((c) => ({
        ...c,
        objects: c.objects.map((o) =>
          o.svg && chosenIds.includes(o.id) ? { ...o, svg: { ...o.svg, isColored } } : o,
        ),
      })),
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
    /** Uses less material, or fills it, around what is hidden. False when something does not fit. */
    pack(options: Omit<PackOptions, 'copies' | 'used'>) {
      const items = shown.filter((o) => o.paths.length);
      const used = objects.filter((o) => o.hidden && o.paths.length).map(footprint);
      const packed = pack(items, { ...options, copies, used });
      if (!packed) return false;
      const places = new Map(packed.items.slice(0, items.length).map((o) => [o.id, o]));
      const added: DesignObject[] = [];
      for (let i = items.length; i < packed.items.length; i += items.length)
        added.push(...regroup(packed.items.slice(i, i + items.length), newId));
      step((c) => ({
        ...c,
        copies: packed.copies,
        objects: [
          ...c.objects.map((o) => {
            const { across, along, rotate } = places.get(o.id) ?? o;
            return { ...o, across, along, rotate };
          }),
          ...added,
        ],
      }));
      return true;
    },
    toggleMirror: () => step((c) => ({ ...c, mirror: !c.mirror, objects: mirrorItems(c.objects) })),
    /** Replaces the design. As a step, so opening a project by mistake can be undone. */
    load: (content: Content, isRestore = false) => {
      // Ids are only unique within a session.
      const next = { ...content, objects: regroup(content.objects, () => ++lastId.current) };
      if (isRestore) setHistory((h) => (h.present === EMPTY && !h.past.length ? start(next) : h));
      else step(() => next);
      setSelection({ ids: [], isNew: false });
    },
  };
}
export type Design = ReturnType<typeof useDesign>;

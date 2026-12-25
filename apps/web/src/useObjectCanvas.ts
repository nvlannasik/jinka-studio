import {
  type Box,
  bounds,
  type Corner,
  cornerOf,
  cornerScale,
  dist,
  extent,
  footprint,
  frameAround,
  isInside,
  type Job,
  type Path,
  type Point,
  type SnapLines,
  type Snapped,
  snap,
} from '@jinka/core';
import { type MouseEvent, type PointerEvent, useEffect, useRef } from 'react';
import { type Design, type DesignObject, unitOf } from './useDesign';

/** What both views show and change. */
/** How strong the lines are that the blade has yet to cut. */
export const TO_CUT = 0.3;
export interface ObjectViewProps {
  /** null when nothing is cut. */
  job: Job | null;
  /** The part of it that is cut already, while the machine is at work. */
  cutPaths: Path[] | null;
  objects: DesignObject[];
  chosen: DesignObject[];
  /** How far each copy lies from the first. */
  places: Point[];
  mirror: boolean;
  onSelect: Design['select'];
  onMove: Design['move'];
  /** Turns what is chosen by 90 degrees. */
  onTurn: () => void;
  onRotate: Design['rotate'];
  onResize: Design['resizeCorner'];
  margin: number;
  /** Not read here: a new theme only has to draw the picture again. */
  theme: string;
  /** Kept between objects when snapping. */
  gap: number;
  /** Of the material, counted from the margin. */
  snapLines: { x: SnapLines | null; y: SnapLines | null };
}
export interface Pen {
  g: CanvasRenderingContext2D;
  w: number;
  h: number;
  font: string;
  /** Resolves a custom property like `--ink` for the current theme. */
  color: (name: string) => string;
  /** What the dragged object is aligned to, counted from the margin. */
  guides: Snapped['guides'];
  /** Drawn to choose what it touches, in mm from the start of the cut. */
  marquee: Box | null;
  /** While turning: how far, and where the pointer is on the canvas. */
  angle: { text: string; at: Point } | null;
}
/** Around what is chosen. The `button` also turns by 90 degrees when it is only clicked. */
export type Handle = Corner | 'button' | 'beside';
interface CanvasView<V> {
  fit: (w: number, h: number) => V;
  draw: (pen: Pen, view: V) => void;
  /** From pixels to mm from the start of the cut. */
  toMaterial: (px: Point, view: V, w: number, h: number) => Point;
  mmPerPixel: (view: V) => number;
  handleAt?: (px: Point, view: V, w: number, h: number) => { handle: Handle; cursor: string } | undefined;
  /** Dragging beside the objects draws a marquee, unless it already means `onTurn`. With Shift it always does. */
  hasMarquee?: boolean;
  /** Dragging beside the objects, in pixels since the last call. */
  onTurn?: (dx: number, dy: number) => void;
  /** Scrolling or pinching at a point of the canvas. Above 1 is larger. */
  onZoom?: (factor: number, at: Point, w: number, h: number) => void;
}

const SNAP_PIXELS = 7;
/** A hand is never quite still while it clicks. */
const CLICK_PIXELS = 3;
const TURN_STEP = 15;

/** What the object covers, in mm from the start of the cut. */
export function boxOf(object: DesignObject, margin: number): Box {
  const b = footprint(object);
  return { ...b, x: b.x + margin, y: b.y + margin };
}

const boxBetween = (a: Point, b: Point): Box => ({
  x: Math.min(a[0], b[0]),
  y: Math.min(a[1], b[1]),
  w: Math.abs(a[0] - b[0]),
  h: Math.abs(a[1] - b[1]),
});
/** Everything on the material with all copies, in mm from the start of the cut. null when there is nothing. */
export function usedArea({ objects, places, margin, job }: ObjectViewProps): Box | null {
  const { x, y, w, h } = extent(objects.filter((o) => o.paths.length));
  if (!Number.isFinite(w)) return null;
  const corners = places.flatMap(([dx, dy]): Point[] => [
    [x + margin + dx, y + margin + dy],
    [x + w + margin + dx, y + h + margin + dy],
  ]);
  // The weeding box lies further out.
  return bounds([{ closed: false, pts: corners }, ...(job?.paths ?? [])]);
}

/** The corners of the frame around objects, one after the other, in mm from the start of the cut. */
export const cornersAround = (objects: DesignObject[], margin: number) =>
  (
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const
  ).map(([x, y]) => {
    const corner: Corner = { x, y };
    const [across, along] = cornerOf(frameAround(objects), corner);
    return { corner, at: [across + margin, along + margin] as Point };
  });

/** A canvas on which objects can be picked and dragged. Redraws on resize and theme change. */
export function useObjectCanvas<V>(p: ObjectViewProps, view: CanvasView<V>) {
  const ref = useRef<HTMLCanvasElement>(null);
  const redraw = useRef(() => {});
  /** The view stays as it was when the drag began, so nothing slides under the pointer. */
  const drag = useRef<{
    objects: DesignObject[];
    /** Chosen when it turns out to be a click, because then only this was meant. */
    clicked: number[];
    handle?: Handle;
    from: Point;
    view: V;
    key: string;
    hasMoved: boolean;
  } | null>(null);
  const marquee = useRef<{ from: Point; to: Point; view: V; isAdding: boolean } | null>(null);
  const guides = useRef<Snapped['guides']>({});
  const angle = useRef<Pen['angle']>(null);
  const turnFrom = useRef<Point | null>(null);

  /** What is hidden cannot be picked or moved. Its place still counts for the view and for snapping. */
  const shown = p.objects.filter((o) => !o.hidden);
  const pointOf = (e: MouseEvent<HTMLCanvasElement>) => {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const seen = drag.current?.view ?? marquee.current?.view ?? view.fit(width, height);
    const px: Point = [e.clientX - left, e.clientY - top];
    const at = view.toMaterial(px, seen, width, height);
    const over = view.handleAt?.(px, seen, width, height);
    const object = objectAt(at);
    // Stickers lie close together: beside a corner there may be another object, which can be picked as usual.
    const isCovered = over?.handle === 'beside' && object && !p.chosen.includes(object);
    return { px, at, seen, handle: isCovered ? undefined : over };
  };
  /** The smallest one, so an object inside another can be picked. */
  const objectAt = ([x, y]: Point) =>
    shown
      .filter((o) => isInside(frameAround([o]), [x - p.margin, y - p.margin]))
      .sort((a, b) => a.width * a.height - b.width * b.height)[0];

  function onPointerDown(e: PointerEvent<HTMLCanvasElement>) {
    if (e.button) return;
    const { at, seen, handle: over } = pointOf(e);
    const chosenIds = p.chosen.map((o) => o.id);
    const isAdding = e.shiftKey || e.metaKey || e.ctrlKey;
    const object = objectAt(at);
    if (object && isAdding && !over) {
      const unit = unitOf(shown, object);
      const rest = chosenIds.filter((id) => !unit.includes(id));
      // The last one cannot be taken away, because something is always chosen.
      p.onSelect(rest.length === chosenIds.length ? [...chosenIds, ...unit] : rest.length ? rest : unit);
      return;
    }
    if (over || object) {
      const clicked = object ? unitOf(shown, object) : chosenIds;
      const isChosen = over || chosenIds.includes(object!.id);
      const objects = isChosen ? p.chosen : shown.filter((o) => clicked.includes(o.id));
      drag.current = {
        objects,
        clicked,
        from: at,
        view: seen,
        key: `drag ${e.timeStamp}`,
        hasMoved: false,
      };
      if (over) drag.current.handle = over.handle;
      if (!isChosen) p.onSelect(clicked);
    } else if (view.hasMarquee && (isAdding || !view.onTurn))
      marquee.current = { from: at, to: at, view: seen, isAdding };
    else if (view.onTurn) turnFrom.current = [e.clientX, e.clientY];
    else return;
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: PointerEvent<HTMLCanvasElement>) {
    if (turnFrom.current) {
      const [x, y] = turnFrom.current;
      turnFrom.current = [e.clientX, e.clientY];
      view.onTurn?.(e.clientX - x, e.clientY - y);
      return;
    }
    const { px, at, handle } = pointOf(e);
    if (marquee.current) {
      marquee.current.to = at;
      redraw.current();
      return;
    }
    if (!drag.current) {
      e.currentTarget.style.cursor = handle?.cursor ?? (objectAt(at) ? 'grab' : '');
      return;
    }
    const { objects, handle: held, from, key, view: seen } = drag.current;
    const [dx, dy] = [at[0] - from[0], at[1] - from[1]];
    const isTurning = held === 'button' || held === 'beside';
    if (Math.hypot(dx, dy) > (isTurning ? CLICK_PIXELS * view.mmPerPixel(seen) : 0))
      drag.current.hasMoved = true;
    const box = extent(objects);
    if (isTurning) {
      if (!drag.current.hasMoved) return;
      const directionOf = ([x, y]: Point) =>
        (Math.atan2(y - p.margin - box.y - box.h / 2, x - p.margin - box.x - box.w / 2) * 180) / Math.PI;
      // Several objects have no angle of their own, so theirs counts from how they were.
      const before = objects.length === 1 ? objects[0]!.rotate : 0;
      const stepSize = e.shiftKey ? TURN_STEP : 1;
      const wanted = Math.round((before + directionOf(at) - directionOf(from)) / stepSize) * stepSize;
      angle.current = { text: `${((wanted % 360) + 360) % 360}°`, at: px };
      p.onRotate(objects, wanted - before, key);
      // The angle can stay the same while the pointer moves on.
      redraw.current();
      return;
    }
    if (held) {
      const frame = frameAround(objects);
      const [x, y] = cornerOf(frame, held);
      p.onResize(objects, held, cornerScale(frame, held, [x + dx, y + dy]), key);
      return;
    }
    const place = (start: number, by: number) => Math.max(0, Math.round((start + by) * 10) / 10);
    const moved = { ...box, x: place(box.x, dx), y: place(box.y, dy) };
    const others = p.objects.filter((o) => !objects.some((moving) => moving.id === o.id)).map(footprint);
    const to = e.altKey
      ? { ...moved, guides: {} }
      : snap(moved, others, p.snapLines, p.gap, SNAP_PIXELS * view.mmPerPixel(seen));
    guides.current = to.guides;
    p.onMove(objects, { across: to.x, along: to.y }, key);
  }
  function onLostPointerCapture() {
    const { current: area } = marquee;
    if (area) {
      const box = boxBetween(area.from, area.to);
      const touched = shown.filter((o) => {
        const b = boxOf(o, p.margin);
        return (
          box.x < b.x + b.w && b.x < box.x + box.w && box.y < b.y + b.h && b.y < box.y + box.h && box.w > 0
        );
      });
      const ids = new Set(touched.flatMap((o) => unitOf(shown, o)));
      if (ids.size)
        p.onSelect(area.isAdding ? [...new Set([...p.chosen.map((o) => o.id), ...ids])] : [...ids]);
    }
    marquee.current = null;
    if (drag.current && !drag.current.hasMoved) {
      if (drag.current.handle === 'button') p.onTurn();
      else if (!drag.current.handle) p.onSelect(drag.current.clicked);
    }
    angle.current = null;
    drag.current = null;
    guides.current = {};
    turnFrom.current = null;
    redraw.current();
  }

  /** One object out of its group. */
  function onDoubleClick(e: MouseEvent<HTMLCanvasElement>) {
    const object = objectAt(pointOf(e).at);
    if (object) p.onSelect([object.id]);
  }

  // The views are memoised, so a render means that something in the picture changed.
  useEffect(() => {
    redraw.current = () => {
      const canvas = ref.current!;
      const { width: w, height: h } = canvas.getBoundingClientRect();
      if (!w || !h) return;
      const dpr = devicePixelRatio || 1;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const g = canvas.getContext('2d')!;
      g.scale(dpr, dpr);
      const css = getComputedStyle(canvas);
      // A custom property reads back as written, and canvas cannot parse light-dark(). `color` reads back resolved.
      const color = (name: string) => {
        canvas.style.color = `var(${name})`;
        return css.color;
      };
      view.draw(
        {
          g,
          w,
          h,
          font: css.fontFamily,
          color,
          guides: guides.current,
          angle: angle.current,
          marquee: marquee.current && boxBetween(marquee.current.from, marquee.current.to),
        },
        drag.current?.view ?? marquee.current?.view ?? view.fit(w, h),
      );
    };
    redraw.current();
  });

  const onZoom = useRef(view.onZoom);
  onZoom.current = view.onZoom;
  // Not onWheel: React listens passively, and then the page scrolls too.
  useEffect(() => {
    const canvas = ref.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { left, top, width, height } = canvas.getBoundingClientRect();
      // Pinching on a trackpad arrives as a wheel with ctrlKey, in smaller steps.
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      onZoom.current?.(factor, [e.clientX - left, e.clientY - top], width, height);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const again = () => redraw.current();
    const resize = new ResizeObserver(again);
    resize.observe(ref.current!);
    const theme = matchMedia('(prefers-color-scheme: dark)');
    theme.addEventListener('change', again);
    return () => {
      resize.disconnect();
      theme.removeEventListener('change', again);
    };
  }, []);

  return { ref, onPointerDown, onPointerMove, onLostPointerCapture, onDoubleClick };
}

/** Skips points closer than half a pixel: 500 copies are 250,000 points. */
export function stroke(g: CanvasRenderingContext2D, { pts, closed }: Path, at: (q: Point) => Point) {
  g.beginPath();
  let drawn = at(pts[0]!);
  g.moveTo(...drawn);
  pts.forEach((q, i) => {
    const next = at(q);
    if (dist(drawn, next) < 0.5 && i < pts.length - 1) return;
    g.lineTo(...next);
    drawn = next;
  });
  if (closed) g.closePath();
  g.stroke();
}

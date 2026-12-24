import {
  type Box,
  type Corner,
  cornerScale,
  dist,
  footprint,
  type Path,
  type Point,
  type Rotation,
  type SnapLines,
  type Snapped,
  snap,
} from '@jinka/core';
import { type PointerEvent, useEffect, useRef } from 'react';
import type { Design, DesignObject } from './useDesign';

/** What both views show and change. */
export interface ObjectViewProps {
  objects: DesignObject[];
  selectedId: number | undefined;
  onSelect: Design['select'];
  onMove: Design['place'];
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
}
/** What can be dragged or clicked around the selected object. */
export type Handle = Corner | 'turn';
interface CanvasView<V> {
  fit: (w: number, h: number) => V;
  draw: (pen: Pen, view: V) => void;
  /** From pixels to mm from the start of the cut. */
  toMaterial: (px: Point, view: V, w: number, h: number) => Point;
  mmPerPixel: (view: V) => number;
  handleAt?: (px: Point, view: V, w: number, h: number) => { handle: Handle; cursor: string } | undefined;
  /** Dragging beside the objects, in pixels since the last call. */
  onTurn?: (dx: number, dy: number) => void;
  /** Scrolling or pinching at a point of the canvas. Above 1 is larger. */
  onZoom?: (factor: number, at: Point, w: number, h: number) => void;
}

const SNAP_PIXELS = 7;

/** What the object covers, in mm from the start of the cut. */
export function boxOf(object: DesignObject, margin: number): Box {
  const b = footprint(object);
  return { ...b, x: b.x + margin, y: b.y + margin };
}

/** A canvas on which objects can be picked and dragged. Redraws on resize and theme change. */
export function useObjectCanvas<V>(p: ObjectViewProps, view: CanvasView<V>) {
  const ref = useRef<HTMLCanvasElement>(null);
  const redraw = useRef(() => {});
  /** The view stays as it was when the drag began, so nothing slides under the pointer. */
  const drag = useRef<{
    object: DesignObject;
    /** Only while resizing. */
    corner?: Corner;
    from: Point;
    view: V;
    key: string;
  } | null>(null);
  const guides = useRef<Snapped['guides']>({});
  const turnFrom = useRef<Point | null>(null);

  const pointOf = (e: PointerEvent<HTMLCanvasElement>) => {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const seen = drag.current?.view ?? view.fit(width, height);
    const px: Point = [e.clientX - left, e.clientY - top];
    return {
      at: view.toMaterial(px, seen, width, height),
      seen,
      handle: view.handleAt?.(px, seen, width, height),
    };
  };
  /** The smallest one, so an object inside another can be picked. */
  const objectAt = ([x, y]: Point) =>
    p.objects
      .map((object) => ({ object, box: boxOf(object, p.margin) }))
      .filter(({ box: b }) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)
      .sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h)[0]?.object;

  function onPointerDown(e: PointerEvent<HTMLCanvasElement>) {
    if (e.button) return;
    const { at, seen, handle: over } = pointOf(e);
    const selected = p.objects.find((o) => o.id === p.selectedId);
    const key = `drag ${e.timeStamp}`;
    if (selected && over?.handle === 'turn') {
      const rotate = ((selected.rotate + 90) % 360) as Rotation;
      p.onMove(selected.id, { rotate }, key);
      return;
    }
    const object = selected && over ? selected : objectAt(at);
    if (object) {
      drag.current = { object, from: at, view: seen, key };
      if (over && over.handle !== 'turn') drag.current.corner = over.handle;
      p.onSelect(object.id);
    } else if (view.onTurn) turnFrom.current = [e.clientX, e.clientY];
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
    const { at, handle } = pointOf(e);
    if (!drag.current) {
      e.currentTarget.style.cursor = handle?.cursor ?? (objectAt(at) ? 'grab' : '');
      return;
    }
    const { object, corner, from, key, view: seen } = drag.current;
    const [dx, dy] = [at[0] - from[0], at[1] - from[1]];
    const box = footprint(object);
    if (corner) {
      const to: Point = [box.x + corner.x * box.w + dx, box.y + corner.y * box.h + dy];
      p.onResize(object, corner, cornerScale(box, corner, to), key);
      return;
    }
    const place = (start: number, by: number) => Math.max(0, Math.round((start + by) * 10) / 10);
    const moved = { ...box, x: place(box.x, dx), y: place(box.y, dy) };
    const others = p.objects.filter((o) => o.id !== object.id).map(footprint);
    const to = e.altKey
      ? { ...moved, guides: {} }
      : snap(moved, others, p.snapLines, p.gap, SNAP_PIXELS * view.mmPerPixel(seen));
    guides.current = to.guides;
    p.onMove(object.id, { across: to.x, along: to.y }, key);
  }
  function onLostPointerCapture() {
    drag.current = null;
    guides.current = {};
    turnFrom.current = null;
    redraw.current();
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
        { g, w, h, font: css.fontFamily, color, guides: guides.current },
        drag.current?.view ?? view.fit(w, h),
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

  return { ref, onPointerDown, onPointerMove, onLostPointerCapture };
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

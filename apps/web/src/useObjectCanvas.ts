import { type Box, dist, footprint, type Path, type Point } from '@jinka/core';
import { type PointerEvent, useEffect, useRef } from 'react';
import type { Design, DesignObject } from './useDesign';

/** What both views show and change. */
export interface ObjectViewProps {
  objects: DesignObject[];
  selectedId: number | undefined;
  onSelect: Design['select'];
  onMove: Design['place'];
  margin: number;
}
export interface Pen {
  g: CanvasRenderingContext2D;
  w: number;
  h: number;
  font: string;
  /** Resolves a custom property like `--ink` for the current theme. */
  color: (name: string) => string;
}
interface CanvasView<V> {
  fit: (w: number, h: number) => V;
  draw: (pen: Pen, view: V) => void;
  /** From pixels to mm from the start of the cut. */
  toMaterial: (px: Point, view: V, w: number, h: number) => Point;
  /** Dragging beside the objects, in pixels since the last call. */
  onTurn?: (dx: number, dy: number) => void;
}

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
  const drag = useRef<{ object: DesignObject; from: Point; view: V; key: string } | null>(null);
  const turnFrom = useRef<Point | null>(null);

  const pointOf = (e: PointerEvent<HTMLCanvasElement>): { at: Point; seen: V } => {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const seen = drag.current?.view ?? view.fit(width, height);
    return { at: view.toMaterial([e.clientX - left, e.clientY - top], seen, width, height), seen };
  };
  /** The smallest one, so an object inside another can be picked. */
  const objectAt = ([x, y]: Point) =>
    p.objects
      .map((object) => ({ object, box: boxOf(object, p.margin) }))
      .filter(({ box: b }) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)
      .sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h)[0]?.object;

  function onPointerDown(e: PointerEvent<HTMLCanvasElement>) {
    if (e.button) return;
    const { at, seen } = pointOf(e);
    const object = objectAt(at);
    if (object) {
      drag.current = { object, from: at, view: seen, key: `drag ${e.timeStamp}` };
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
    const { at } = pointOf(e);
    if (!drag.current) {
      e.currentTarget.style.cursor = objectAt(at) ? 'grab' : '';
      return;
    }
    const { object, from, key } = drag.current;
    const place = (start: number, by: number) => Math.max(0, Math.round((start + by) * 10) / 10);
    const to = {
      across: place(object.across, at[0] - from[0]),
      along: place(object.along, at[1] - from[1]),
    };
    p.onMove(object.id, to, key);
  }
  function onLostPointerCapture() {
    drag.current = null;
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
      view.draw({ g, w, h, font: css.fontFamily, color }, drag.current?.view ?? view.fit(w, h));
    };
    redraw.current();
  });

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

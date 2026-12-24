import { bounds, dist, type Job, type Point } from '@jinka/core';
import { memo, useEffect, useRef } from 'react';
import type { LengthUnit } from './settings';
import { formatLength } from './text';

interface PreviewProps {
  job: Job | null;
  unit: LengthUnit;
  /** How far the head can go from the machine origin. */
  reach: number;
  materialWidth: number;
  /** null for a roll. */
  materialLength: number | null;
  margin: number;
  origin: Point;
  /** null while no machine is connected. */
  head: Point | null;
  frontView: boolean;
}

const RULER = 28;
const EDGE = 14;
const STEPS = [1, 5, 10, 20, 50, 100, 200];

/** The material as it lies in the machine. From the front, zero is at the bottom right. */
export const Preview = memo(function Preview(props: PreviewProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const redraw = useRef(() => {});

  useEffect(() => {
    redraw.current = () => draw(ref.current!, props);
    redraw.current();
  }, [props]);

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

  return <canvas ref={ref} className="preview" role="img" aria-label="Pratinjau jalur potong di bahan" />;
});

function draw(canvas: HTMLCanvasElement, p: PreviewProps) {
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

  const usableW = w - RULER - EDGE;
  const usableH = h - RULER - EDGE;
  const materialEnd = Math.min(p.reach, p.origin[0] + p.materialWidth);
  let [viewW, viewH] = [p.reach, 0];
  if (p.job) {
    const b = bounds(p.job.paths);
    // Material narrower than the machine is shown whole; a full roll would make the design tiny.
    const material = materialEnd < p.reach ? materialEnd + 5 : 0;
    viewW = Math.max(40, material, p.origin[0] + b.x + b.w + p.margin + 5, (p.head?.[0] ?? 0) + 10);
    viewH = Math.max(
      40,
      p.materialLength === null ? 0 : p.origin[1] + p.materialLength + 5,
      p.origin[1] + b.y + b.h + p.margin + 5,
      (p.head?.[1] ?? 0) + 10,
    );
  }
  const s = viewH ? Math.min(usableW / viewW, usableH / viewH) : usableW / viewW;
  const toX = (across: number) => (p.frontView ? w - RULER - across * s : RULER + across * s);
  const toY = (along: number) => (p.frontView ? h - RULER - along * s : RULER + along * s);
  const farY = p.frontView ? 0 : h;

  // The grid covers what the head can reach, the white part is the material.
  const visible = (w - RULER) / s;
  const edge = Math.min(p.reach, visible);
  const [matFrom, matTo] = [toX(p.origin[0]), toX(Math.min(materialEnd, visible))];
  const matBottom = toY(p.origin[1]);
  const matTop = p.materialLength === null ? farY : toY(p.origin[1] + p.materialLength);
  g.fillStyle = color('--mat');
  g.fillRect(
    Math.min(matFrom, matTo),
    Math.min(matBottom, matTop),
    Math.abs(matTo - matFrom),
    Math.abs(matTop - matBottom),
  );

  const line = (x0: number, y0: number, x1: number, y1: number) => {
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
  };
  const step = STEPS.find((v) => v * s >= 44) ?? 500;
  g.font = `500 11px ${css.fontFamily}`;
  g.textBaseline = 'middle';
  g.lineWidth = 1;
  g.strokeStyle = color('--mat-grid');
  g.fillStyle = color('--mute');
  g.beginPath();
  for (let u = 0; u <= edge; u += step) {
    line(toX(u), toY(0), toX(u), farY);
    g.textAlign = 'center';
    g.fillText(formatLength(u, p.unit), toX(u), p.frontView ? h - RULER / 2 : RULER / 2);
  }
  for (let v = 0; RULER + v * s <= h; v += step) {
    line(toX(0), toY(v), toX(edge), toY(v));
    g.textAlign = 'center';
    if (v) g.fillText(formatLength(v, p.unit), p.frontView ? w - RULER / 2 : RULER / 2, toY(v));
  }
  g.fillText(
    p.unit,
    p.frontView ? w - RULER / 2 + 2 : RULER / 2 - 2,
    p.frontView ? h - RULER / 2 : RULER / 2,
  );
  g.stroke();
  if (edge === p.reach) {
    g.strokeStyle = color('--mute');
    g.beginPath();
    line(toX(edge), toY(0), toX(edge), farY);
    g.stroke();
  }

  if (p.job) {
    const at = ([across, along]: Point): Point => [toX(across + p.origin[0]), toY(along + p.origin[1])];
    g.strokeStyle = color('--travel');
    g.setLineDash([2, 4]);
    g.beginPath();
    let last: Point = [0, 0];
    for (const { pts, closed } of p.job.paths) {
      line(...at(last), ...at(pts[0]!));
      last = closed ? pts[0]! : pts.at(-1)!;
    }
    g.stroke();
    g.setLineDash([]);

    g.strokeStyle = color('--blade');
    g.lineWidth = 1.75;
    g.lineJoin = 'round';
    // One stroke per shape, without points closer than half a pixel: 500 copies are 250,000 points.
    for (const { pts, closed } of p.job.paths) {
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
  }

  if (p.head) {
    // Blade: a crosshair on the material, with a mark on both rulers like the carriage on its rail.
    const x = toX(p.head[0]);
    const y = toY(p.head[1]);
    g.strokeStyle = g.fillStyle = color('--ink');
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, 7, 0, 7);
    line(x - 13, y, x + 13, y);
    line(x, y - 13, x, y + 13);
    g.stroke();
    g.fillRect(x - 9, toY(0) - (p.frontView ? 0 : 4), 18, 4);
    g.fillRect(toX(0) - (p.frontView ? 0 : 4), y - 9, 4, 18);
  }
}

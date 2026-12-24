import { bounds, type Job, type Point } from '@jinka/core';
import { memo } from 'react';
import { type LengthUnit, ROLLER_BEHIND_MM } from './settings';
import { formatLength } from './text';
import { boxOf, type ObjectViewProps, type Pen, stroke, useObjectCanvas } from './useObjectCanvas';

interface PreviewProps extends ObjectViewProps {
  job: Job | null;
  unit: LengthUnit;
  /** How far the head can go from the machine origin. */
  reach: number;
  materialWidth: number;
  /** null for a roll. */
  materialLength: number | null;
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
  const canvas = useObjectCanvas<View>(props, {
    fit: (w, h) => fit(props, w, h),
    draw: (pen, view) => draw(pen, props, view),
    toMaterial([x, y], { s }, w, h) {
      const px = props.frontView ? [w - x, h - y] : [x, y];
      return [(px[0]! - RULER) / s - props.origin[0], (px[1]! - RULER) / s - props.origin[1]];
    },
  });
  return <canvas {...canvas} className="preview" role="img" aria-label="Pratinjau jalur potong di bahan" />;
});

interface View {
  /** Pixels per mm. */
  s: number;
  materialEnd: number;
}
function fit(p: PreviewProps, w: number, h: number): View {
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
  return { s: viewH ? Math.min(usableW / viewW, usableH / viewH) : usableW / viewW, materialEnd };
}

function draw({ g, w, h, font, color }: Pen, p: PreviewProps, { s, materialEnd }: View) {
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

  if (p.materialLength !== null) {
    // The end of a sheet that the rollers no longer hold.
    const held = toY(p.origin[1] + Math.max(0, p.materialLength - ROLLER_BEHIND_MM));
    g.fillStyle = color('--loose');
    g.fillRect(
      Math.min(matFrom, matTo),
      Math.min(held, matTop),
      Math.abs(matTo - matFrom),
      Math.abs(matTop - held),
    );
  }

  const line = (x0: number, y0: number, x1: number, y1: number) => {
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
  };
  const step = STEPS.find((v) => v * s >= 44) ?? 500;
  g.font = `500 11px ${font}`;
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
    for (const path of p.job.paths) stroke(g, path, at);
  }

  // With a single object there is nothing to tell apart.
  const selected = p.objects.length > 1 && p.objects.find((o) => o.id === p.selectedId);
  if (selected) {
    const b = boxOf(selected, p.margin);
    const [x0, x1] = [toX(b.x + p.origin[0]), toX(b.x + b.w + p.origin[0])];
    const [y0, y1] = [toY(b.y + p.origin[1]), toY(b.y + b.h + p.origin[1])];
    g.strokeStyle = color('--focus');
    g.lineWidth = 1.5;
    g.strokeRect(Math.min(x0, x1) - 4, Math.min(y0, y1) - 4, Math.abs(x1 - x0) + 8, Math.abs(y1 - y0) + 8);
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

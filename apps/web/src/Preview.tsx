import { type Box, bounds, dist, type Job, MARK_ARM_MM, type Point } from '@jinka/core';
import { Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import { memo, useState } from 'react';
import { IconButton } from './IconButton';
import { pictureOf } from './pictures';
import { type LengthUnit, ROLLER_BEHIND_MM } from './settings';
import { formatLength } from './text';
import type { DesignObject } from './useDesign';
import { boxAround, boxOf, type ObjectViewProps, type Pen, stroke, useObjectCanvas } from './useObjectCanvas';
import { keepInside, type Viewport, zoomAt } from './viewport';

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
  mirror: boolean;
  /** To be printed on the sheet, in mm from its right front corner. */
  marks: Point[];
}

const RULER = 28;
const EDGE = 14;
/** For the message and the buttons above the drawing. */
const TOP = 64;
const STEPS = [1, 5, 10, 20, 50, 100, 200];

/** The material as it lies in the machine. From the front, zero is at the bottom right. */
export const Preview = memo(function Preview(props: PreviewProps) {
  /** null shows everything, also when the design grows. */
  const [seen, setSeen] = useState<Viewport | null>(null);
  const [count, setCount] = useState(props.objects.length);
  if (count !== props.objects.length) {
    setCount(props.objects.length);
    // A new object may be outside the enlarged part.
    if (count < props.objects.length) setSeen(null);
  }
  const sizeOf = (w: number, h: number): Point => [w - RULER - EDGE, h - RULER - TOP];
  const zoom = (factor: number, [x, y]: Point, w: number, h: number) => {
    const whole = fit(props, w, h);
    const at: Point = props.frontView ? [w - RULER - x, h - RULER - y] : [x - RULER, y - RULER];
    setSeen((now) => {
      const next = keepInside(zoomAt(now ?? whole, at, factor), sizeOf(w, h), whole.end);
      return next.s > whole.s * 1.001 ? next : null;
    });
  };
  const zoomMiddle = (factor: number) => {
    const { width, height } = canvas.ref.current!.getBoundingClientRect();
    zoom(factor, [width / 2, height / 2], width, height);
  };

  function pan(dx: number, dy: number) {
    const k = props.frontView ? 1 : -1;
    const { width, height } = canvas.ref.current!.getBoundingClientRect();
    const { end } = fit(props, width, height);
    setSeen(
      (v) =>
        v &&
        keepInside(
          { ...v, start: v.start + (k * dx) / v.s, from: v.from + (k * dy) / v.s },
          sizeOf(width, height),
          end,
        ),
    );
  }

  const canvas = useObjectCanvas<View>(props, {
    fit(w, h) {
      const whole = fit(props, w, h);
      return seen ? { ...whole, ...keepInside(seen, sizeOf(w, h), whole.end) } : whole;
    },
    onZoom: zoom,
    hasMarquee: true,
    onTurn: seen ? pan : undefined,
    draw: (pen, view) => draw(pen, props, view),
    toMaterial([x, y], { s, start, from }, w, h) {
      const px = props.frontView ? [w - x, h - y] : [x, y];
      return [(px[0]! - RULER) / s + start - props.origin[0], (px[1]! - RULER) / s + from - props.origin[1]];
    },
    mmPerPixel: ({ s }) => 1 / s,
    handleAt([x, y], view, w, h) {
      const frame = frameOf(props, view, w, h);
      if (!frame) return;
      if (dist([x, y], turnButton(frame)) <= TURN_RADIUS + 2) return { handle: 'turn', cursor: 'pointer' };
      const corner = frame.corners.find(({ at }) => dist([x, y], at) <= 10);
      if (!corner) return;
      const isFalling = (corner.at[0] === frame.left) === (corner.at[1] === frame.top);
      return { handle: corner.corner, cursor: isFalling ? 'nwse-resize' : 'nesw-resize' };
    },
  });
  return (
    <>
      <canvas {...canvas} className="preview" role="img" aria-label="Pratinjau jalur potong di bahan" />
      <div className="zoom">
        <IconButton icon={ZoomOut} label="Perkecil" disabled={!seen} onClick={() => zoomMiddle(1 / 1.5)} />
        <IconButton icon={ZoomIn} label="Perbesar" onClick={() => zoomMiddle(1.5)} />
        <IconButton icon={Maximize} label="Paskan ke layar" disabled={!seen} onClick={() => setSeen(null)} />
      </div>
    </>
  );
});

const TURN_RADIUS = 11;

/** What is chosen on the screen, a little larger so the lines stay visible. */
function frameOf(p: PreviewProps, { s, start, from }: Viewport, w: number, h: number) {
  if (!p.chosen.length) return;
  const b = boxAround(p.chosen, p.margin);
  const side = (mm: number, far: 0 | 1, size: number) => {
    const px = RULER + mm * s + (far ? 5 : -5);
    return p.frontView ? size - px : px;
  };
  const corners = ([0, 1] as const).flatMap((x) =>
    ([0, 1] as const).map((y) => ({
      corner: { x, y },
      at: [
        side(p.origin[0] - start + b.x + x * b.w, x, w),
        side(p.origin[1] - from + b.y + y * b.h, y, h),
      ] as Point,
    })),
  );
  const [xs, ys] = [corners.map((c) => c.at[0]), corners.map((c) => c.at[1])];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return { corners, left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}
type Frame = NonNullable<ReturnType<typeof frameOf>>;
const turnButton = ({ left, top, width }: Frame): Point => [left + width / 2, top - 22];

interface View extends Viewport {
  materialEnd: number;
  /** How far there is something to see. */
  end: Point;
}
/** Shows everything. Does not start at the machine origin once much of a roll has been cut. */
function fit(p: PreviewProps, w: number, h: number): View {
  const usableW = w - RULER - EDGE;
  const usableH = h - RULER - TOP;
  const materialEnd = Math.min(p.reach, p.origin[0] + p.materialWidth);
  let [viewW, viewH] = [p.reach, 0];
  const from = Math.max(0, Math.min(p.origin[1], p.head?.[1] ?? 0) - 20);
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
  const s = viewH ? Math.min(usableW / viewW, usableH / (viewH - from)) : usableW / viewW;
  return {
    s,
    start: 0,
    from,
    materialEnd,
    end: [Math.max(p.reach, viewW), Math.max(viewH, from + usableH / s)],
  };
}

function draw({ g, w, h, font, color, guides, marquee }: Pen, p: PreviewProps, view: View) {
  const { s, start, from, materialEnd } = view;
  const toX = (across: number) =>
    p.frontView ? w - RULER - (across - start) * s : RULER + (across - start) * s;
  const toY = (along: number) => (p.frontView ? h - RULER - (along - from) * s : RULER + (along - from) * s);
  const farY = p.frontView ? 0 : h;

  // The grid covers what the head can reach, the white part is the material.
  const visible = start + (w - RULER) / s;
  const edge = Math.min(p.reach, visible);
  const [matFrom, matTo] = [toX(p.origin[0]), toX(Math.min(materialEnd, visible))];
  const matBottom = toY(p.origin[1]);
  const matTop = p.materialLength === null ? farY : toY(p.origin[1] + p.materialLength);
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
  };
  const step = STEPS.find((v) => v * s >= 44) ?? 500;
  /** The same lines on the cutting mat and, in another color, on the material. */
  const grid = (name: string) => {
    g.lineWidth = 1;
    g.strokeStyle = color(name);
    g.beginPath();
    for (let u = Math.ceil(start / step) * step; u <= edge; u += step) line(toX(u), toY(from), toX(u), farY);
    for (let v = Math.ceil(from / step) * step; RULER + (v - from) * s <= h; v += step)
      line(toX(start), toY(v), toX(edge), toY(v));
    g.stroke();
  };
  /** Keeps what is beyond an enlarged part off the rulers. At zero the handles of an object may stick out. */
  const clip = () => {
    const [x, y] = [start > 0 ? RULER : 0, from > 0 ? RULER : 0];
    g.save();
    g.beginPath();
    g.rect(p.frontView ? 0 : x, p.frontView ? 0 : y, w - x, h - y);
    g.clip();
  };
  clip();
  grid('--desk-grid');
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

  for (const object of p.objects)
    for (const place of p.job?.places ?? [[0, 0]]) drawPicture(object, place as Point);
  function drawPicture({ image, box, width, height, rotate, ...object }: DesignObject, [dx, dy]: Point) {
    const picture = image && pictureOf(image.data);
    if (!picture) return;
    const scale = image.scale / picture.density;
    const b = boxOf({ box, width, height, rotate, ...object }, p.margin);
    g.save();
    g.globalAlpha = 0.45;
    // Turned around the middle of the object, in the same order as the cut lines: mirrored first.
    g.translate(toX(p.origin[0] + b.x + dx + b.w / 2), toY(p.origin[1] + b.y + dy + b.h / 2));
    g.rotate(((rotate + (p.frontView ? 0 : 180)) * Math.PI) / 180);
    g.scale(((p.mirror ? -1 : 1) * s * width) / box.w, (s * height) / box.h);
    g.translate(-box.x - box.w / 2, -box.y - box.h / 2);
    // The background of an image would cover other objects.
    g.beginPath();
    g.rect(box.x, box.y, box.w, box.h);
    g.clip();
    // The lines count from the middle of the first pixel.
    g.drawImage(
      picture.canvas,
      -scale / 2,
      -scale / 2,
      picture.canvas.width * scale,
      picture.canvas.height * scale,
    );
    g.restore();
  }

  g.save();
  g.beginPath();
  g.rect(
    Math.min(matFrom, matTo),
    Math.min(matBottom, matTop),
    Math.abs(matTo - matFrom),
    Math.abs(matTop - matBottom),
  );
  g.clip();
  grid('--mat-grid');
  g.restore();
  g.strokeStyle = color('--travel');
  g.strokeRect(
    Math.min(matFrom, matTo),
    Math.min(matBottom, matTop),
    Math.abs(matTo - matFrom),
    Math.abs(matTop - matBottom),
  );

  g.restore();

  g.font = `500 11px ${font}`;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillStyle = color('--desk-ink');
  for (let u = Math.ceil(start / step) * step; u <= edge; u += step)
    if (u > start || !u) g.fillText(formatLength(u, p.unit), toX(u), p.frontView ? h - RULER / 2 : RULER / 2);
  for (let v = Math.ceil(from / step) * step; RULER + (v - from) * s <= h; v += step)
    if (v > from) g.fillText(formatLength(v, p.unit), p.frontView ? w - RULER / 2 : RULER / 2, toY(v));
  g.fillText(
    p.unit,
    p.frontView ? w - RULER / 2 + 2 : RULER / 2 - 2,
    p.frontView ? h - RULER / 2 : RULER / 2,
  );
  if (edge === p.reach) {
    g.strokeStyle = color('--desk-ink');
    g.beginPath();
    line(toX(edge), toY(from), toX(edge), farY);
    g.stroke();
  }

  clip();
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

    g.lineJoin = 'round';
    // A light edge first: beside the material the line would be lost on the mat.
    for (const [name, width] of [
      ['--mat', 4],
      ['--blade', 1.75],
    ] as const) {
      g.strokeStyle = color(name);
      g.lineWidth = width;
      for (const path of p.job.paths) stroke(g, path, at);
    }
  }

  g.strokeStyle = color('--ink');
  g.lineWidth = 1;
  g.beginPath();
  for (const mark of p.marks) {
    const [x, y] = [toX(p.origin[0] + mark[0]), toY(p.origin[1] + mark[1])];
    const arm = MARK_ARM_MM * s;
    line(x - arm, y, x + arm, y);
    line(x, y - arm, x, y + arm);
  }
  g.stroke();

  g.strokeStyle = color('--focus');
  g.lineWidth = 1;
  g.beginPath();
  if (guides.x !== undefined) {
    const x = toX(p.origin[0] + p.margin + guides.x);
    line(x, matBottom, x, matTop);
  }
  if (guides.y !== undefined) {
    const y = toY(p.origin[1] + p.margin + guides.y);
    line(matFrom, y, matTo, y);
  }
  g.stroke();

  const frame = frameOf(p, view, w, h);
  const outline = (b: Box) =>
    g.strokeRect(
      Math.min(toX(p.origin[0] + b.x), toX(p.origin[0] + b.x + b.w)),
      Math.min(toY(p.origin[1] + b.y), toY(p.origin[1] + b.y + b.h)),
      b.w * s,
      b.h * s,
    );
  if (p.chosen.length > 1) for (const o of p.chosen) outline(boxOf(o, p.margin));
  if (marquee) {
    g.setLineDash([4, 3]);
    outline(marquee);
    g.setLineDash([]);
  }
  if (frame) {
    g.lineWidth = 1.5;
    g.strokeRect(frame.left, frame.top, frame.width, frame.height);
    g.fillStyle = color('--field');
    for (const { at } of frame.corners) {
      g.beginPath();
      g.rect(at[0] - 4.5, at[1] - 4.5, 9, 9);
      g.fill();
      g.stroke();
    }
    // A round arrow: turns by 90 degrees.
    const [x, y] = turnButton(frame);
    g.beginPath();
    g.arc(x, y, TURN_RADIUS, 0, 7);
    g.fill();
    g.stroke();
    g.beginPath();
    g.arc(x, y, 5, -2.6, 1.8);
    g.stroke();
    g.beginPath();
    g.moveTo(x - 6.5, y + 3);
    g.lineTo(x + 0.5, y + 1.5);
    g.lineTo(x - 1, y + 8.5);
    g.closePath();
    g.fillStyle = color('--focus');
    g.fill();
  }

  // Blade: a crosshair on the material, with a mark on both rulers like the carriage on its rail.
  if (p.head) {
    const x = toX(p.head[0]);
    const y = toY(p.head[1]);
    g.strokeStyle = g.fillStyle = color('--ink');
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, 7, 0, 7);
    line(x - 13, y, x + 13, y);
    line(x, y - 13, x, y + 13);
    g.stroke();
  }
  g.restore();
  if (p.head) {
    const [across, along] = p.head;
    g.fillStyle = color('--desk-ink');
    if (across >= start) g.fillRect(toX(across) - 9, toY(from) - (p.frontView ? 0 : 4), 18, 4);
    if (along >= from) g.fillRect(toX(start) - (p.frontView ? 0 : 4), toY(along) - 9, 4, 18);
  }
}

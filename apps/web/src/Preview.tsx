import { type Box, dist, frameAround, MARK_ARM_MM, type Point, rotatePoint } from '@jinka/core';
import { Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import { memo, useState } from 'react';
import { paint, placesOf } from './colors';
import { IconButton } from './IconButton';
import { t } from './i18n';
import { pictureIn } from './pictures';
import { type LengthUnit, ROLLER_BEHIND_MM } from './settings';
import { formatLength } from './text';
import type { DesignObject } from './useDesign';
import {
  boxOf,
  cornersAround,
  type ObjectViewProps,
  type Pen,
  stroke,
  TO_CUT,
  usedArea,
  useObjectCanvas,
} from './useObjectCanvas';
import { keepInside, type Viewport, zoomAt } from './viewport';

interface PreviewProps extends ObjectViewProps {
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
      const px: Point = [x, y];
      if (dist(px, frame.button) <= TURN_RADIUS + 2) return { handle: 'button', cursor: 'pointer' };
      const near = frame.corners
        .map((c) => ({ ...c, away: dist(px, c.at) }))
        .sort((a, b) => a.away - b.away)[0]!;
      const degrees = (Math.atan2(near.out[1], near.out[0]) * 180) / Math.PI;
      if (near.away <= 10)
        return { handle: near.corner, cursor: RESIZE_CURSORS[(Math.round(degrees / 45) + 4) % 4]! };
      if (near.away <= 24 && !frame.contains(px)) return { handle: 'beside', cursor: turnCursor(degrees) };
    },
  });
  return (
    <>
      <canvas {...canvas} className="preview" role="img" aria-label={t('Pratinjau jalur potong di bahan')} />
      <div className="zoom">
        <IconButton
          icon={ZoomOut}
          label={t('Perkecil')}
          disabled={!seen}
          onClick={() => zoomMiddle(1 / 1.5)}
        />
        <IconButton icon={ZoomIn} label={t('Perbesar')} onClick={() => zoomMiddle(1.5)} />
        <IconButton
          icon={Maximize}
          label={t('Paskan ke layar')}
          disabled={!seen}
          onClick={() => setSeen(null)}
        />
      </div>
    </>
  );
});

const TURN_RADIUS = 11;

/** By direction on the screen, from the right and clockwise in steps of 45 degrees. */
const RESIZE_CURSORS = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];

/** Browsers have no cursor for turning. */
function turnCursor(degrees: number): string {
  const arrow = 'M4 16A9.5 9.5 0 0 1 20 16M4 10.500V16h5.500M20 10.500V16h-5.500';
  const line = (color: string, width: number) =>
    `<path d="${arrow}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><g transform="rotate(${Math.round(degrees) + 90} 12 12)">${line('#fff', 4.5)}${line('#15171c', 2)}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 12 12, grab`;
}

/** Around what is chosen, on the screen. A little larger so the lines stay visible. */
function frameOf(p: PreviewProps, { s, start, from }: Viewport, w: number, h: number) {
  if (!p.chosen.length) return;
  const { tilt } = frameAround(p.chosen);
  const way = p.frontView ? -1 : 1;
  const [ax, ay] = (
    [
      [way, 0],
      [0, way],
    ] as Point[]
  ).map((axis) => rotatePoint(axis, tilt, [0, 0])) as [Point, Point];
  const corners = cornersAround(p.chosen, p.margin).map(({ corner, at: [across, along] }) => {
    const [sx, sy] = [corner.x * 2 - 1, corner.y * 2 - 1];
    const out: Point = [sx * ax[0] + sy * ay[0], sx * ax[1] + sy * ay[1]];
    const x = RULER + (p.origin[0] + across - start) * s;
    const y = RULER + (p.origin[1] + along - from) * s;
    const at: Point = p.frontView ? [w - x, h - y] : [x, y];
    return { corner, out, at: [at[0] + 5 * out[0], at[1] + 5 * out[1]] as Point };
  });
  // Above whichever side is at the top, so it stays within reach.
  const sides = corners.map(({ at, out }, i) => {
    const next = corners[(i + 1) % 4]!;
    const up = [(out[0] + next.out[0]) / 2, (out[1] + next.out[1]) / 2] as const;
    return {
      up,
      button: [(at[0] + next.at[0]) / 2 + 22 * up[0], (at[1] + next.at[1]) / 2 + 22 * up[1]] as Point,
    };
  });
  const { button } = sides.sort((a, b) => a.up[1] - b.up[1])[0]!;
  const contains = ([x, y]: Point) =>
    [ax, ay].every((axis) => {
      const along = corners.map(({ at }) => at[0] * axis[0] + at[1] * axis[1]);
      const here = x * axis[0] + y * axis[1];
      return here >= Math.min(...along) && here <= Math.max(...along);
    });
  return { corners, button, contains };
}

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
  const b = usedArea(p);
  if (b) {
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

function draw({ g, w, h, font, color, guides, marquee, angle }: Pen, p: PreviewProps, view: View) {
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

  function drawPicture(object: DesignObject, [dx, dy]: Point) {
    const picture = pictureIn(object);
    if (!picture) return;
    const { box, width, height, rotate } = object;
    const { canvas, place, clip } = picture;
    const b = boxOf(object, p.margin);
    g.save();
    g.globalAlpha = isPrint ? 1 : 0.45;
    // Turned around the middle of the object, in the same order as the cut lines: mirrored first.
    g.translate(toX(p.origin[0] + b.x + dx + b.w / 2), toY(p.origin[1] + b.y + dy + b.h / 2));
    g.rotate(((rotate + (p.frontView ? 0 : 180)) * Math.PI) / 180);
    g.scale(((p.mirror ? -1 : 1) * s * width) / box.w, (s * height) / box.h);
    g.translate(-box.x - box.w / 2, -box.y - box.h / 2);
    if (clip) {
      g.beginPath();
      g.rect(clip.x, clip.y, clip.w, clip.h);
      g.clip();
    }
    g.drawImage(canvas, place.x, place.y, place.w, place.h);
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

  // Once it is about printing, images look as they will come out.
  const isPrint = p.marks.length > 0 || p.objects.some((o) => o.fill || o.backing || o.printOnly);
  for (const object of p.objects)
    for (const place of placesOf(object, p.places)) {
      paint(g, object, p.mirror, color('--mute'), ([across, along]) => [
        toX(p.origin[0] + p.margin + place[0] + across),
        toY(p.origin[1] + p.margin + place[1] + along),
      ]);
      if (!object.hidden) drawPicture(object, place);
    }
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
      g.globalAlpha = p.cutPaths ? TO_CUT : 1;
      for (const path of p.job.paths) stroke(g, path, at);
      g.globalAlpha = 1;
      for (const path of p.cutPaths ?? []) stroke(g, path, at);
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
  const polygon = (points: Point[]) => {
    g.beginPath();
    for (const q of points) g.lineTo(...q);
    g.closePath();
    g.stroke();
  };
  if (p.chosen.length > 1)
    for (const o of p.chosen)
      polygon(
        cornersAround([o], p.margin).map(({ at: [across, along] }) => [
          toX(p.origin[0] + across),
          toY(p.origin[1] + along),
        ]),
      );
  if (marquee) {
    g.setLineDash([4, 3]);
    outline(marquee);
    g.setLineDash([]);
  }
  if (frame) {
    g.lineWidth = 1.5;
    polygon(frame.corners.map(({ at }) => at));
    g.fillStyle = color('--field');
    for (const { at } of frame.corners) {
      g.beginPath();
      g.rect(at[0] - 4.5, at[1] - 4.5, 9, 9);
      g.fill();
      g.stroke();
    }
  }
  // Not while turning: the button would jump from side to side.
  if (frame && !angle) {
    const [x, y] = frame.button;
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
  if (angle) {
    const [x, y] = [Math.min(angle.at[0] + 16, w - 52), Math.min(angle.at[1] + 16, h - 26)];
    g.fillStyle = color('--focus');
    g.beginPath();
    g.roundRect(x, y, 48, 24, 7);
    g.fill();
    g.fillStyle = color('--panel');
    g.font = `600 13px ${font}`;
    g.fillText(angle.text, x + 24, y + 12.5);
  }
}

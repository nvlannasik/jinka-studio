import { bounds, type Job, type Point } from '@jinka/core';
import { memo, useState } from 'react';
import { type Camera, type Point3, project, unproject } from './camera';
import { CLAMP_WIDTH_MM, ROLLER_BEHIND_MM, ROLLER_GAP, RULER_END_MM } from './settings';
import { format } from './text';
import { boxOf, type ObjectViewProps, type Pen, stroke, useObjectCanvas } from './useObjectCanvas';

interface MachineViewProps extends ObjectViewProps {
  job: Job | null;
  /** Where the machine origin is on the ruler of the machine. */
  originRuler: number;
  /** Where cutting starts, from the machine origin. */
  origin: Point;
  /** null while no machine is connected. */
  head: Point | null;
  materialWidth: number;
  /** null for a roll. */
  materialLength: number | null;
  /** On the ruler of the machine. */
  clamps: number[];
}
interface View {
  camera: Camera;
  scale: number;
  center: Point;
}

const FRONT: Camera = { yaw: -12, pitch: 50 };
const ABOVE: Camera = { yaw: 0, pitch: 90 };
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

// Measured: the ruler, the distance to the rollers and their gap, and the width of a clamp. The other sizes are drawn by eye.
const RULER_MAX = 720;
const BODY = { from: -115, to: 835, front: -80, back: 90, bottom: -70, top: 95 };
/** The blade is at 0. */
const ROLLER_Y = ROLLER_BEHIND_MM;
/** The camera turns around the middle of the ruler. */
const PIVOT = RULER_MAX / 2;

type Profile = [back: number, up: number][];
const box = (y0: number, y1: number, z0: number, z1: number): Profile => [
  [y0, z0],
  [y1, z0],
  [y1, z1],
  [y0, z1],
];
const circle = (y: number, z: number, r: number): Profile =>
  Array.from({ length: 20 }, (_, i) => {
    const a = (i / 20) * 2 * Math.PI;
    return [y + r * Math.cos(a), z + r * Math.sin(a)];
  });

/** The machine from above the front, to scale across: where the material, the objects and the clamps are. */
export const MachineView = memo(function MachineView(props: MachineViewProps) {
  const [camera, setCamera] = useState(FRONT);
  const start = props.originRuler + props.origin[0];
  // A roll goes on behind the design; a sheet has its own end.
  const used = props.job ? bounds(props.job.paths) : null;
  // The blade only goes left and right. Along the feed it is the material that moves.
  const front = props.head ? props.origin[1] - props.head[1] : 0;
  const end = front + (props.materialLength ?? Math.max(320, (used ? used.y + used.h : 0) + 80));

  const canvas = useObjectCanvas<View>(props, {
    fit(w, h) {
      const { from, to, back, bottom, top } = BODY;
      const corners = [from, to].flatMap((u) =>
        [
          [BODY.front, bottom],
          [BODY.front, top],
          [back, bottom],
          [back, top],
          [front, 0],
          [end, 0],
          [end, props.materialLength === null ? 60 : 0],
        ].map(([y, z]) => project(camera, [u - PIVOT, y!, z!])),
      );
      const b = bounds([{ pts: corners }]);
      const scale = Math.min((w - 40) / b.w, (h - 130) / b.h);
      // A little lower, below the message and the buttons.
      return {
        camera,
        scale,
        center: [w / 2 - (b.x + b.w / 2) * scale, h / 2 + 10 - (b.y + b.h / 2) * scale],
      };
    },
    toMaterial([x, y], view) {
      const [u, along] = unproject(view.camera, [
        (x - view.center[0]) / view.scale,
        (y - view.center[1]) / view.scale,
      ]);
      return [u + PIVOT - start, along - front];
    },
    mmPerPixel: ({ scale }) => 1 / scale,
    draw: (pen, view) => draw(pen, view, props, start, front, end),
    onTurn: (dx, dy) =>
      setCamera(({ yaw, pitch }) => ({
        yaw: clamp(yaw - dx * 0.3, -60, 60),
        pitch: clamp(pitch + dy * 0.3, 20, 90),
      })),
  });

  return (
    <>
      <canvas
        {...canvas}
        className="preview machine-view"
        role="img"
        aria-label="Letak bahan, objek, dan klip di mesin"
      />
      <div className="camera">
        <button type="button" onClick={() => setCamera(FRONT)}>
          Dari depan
        </button>
        <button type="button" onClick={() => setCamera(ABOVE)}>
          Dari atas
        </button>
        <p className="hint">
          Tarik latar untuk memutar, tarik objek untuk menggeser. Skala sesuai penggaris; bentuk mesin hanya
          perkiraan.
        </p>
      </div>
    </>
  );
});

function draw(
  { g, font, color, guides }: Pen,
  view: View,
  p: MachineViewProps,
  start: number,
  y0: number,
  end: number,
) {
  const at = ([u, y, z]: Point3): Point => {
    const [sx, sy] = project(view.camera, [u - PIVOT, y, z]);
    return [sx * view.scale + view.center[0], sy * view.scale + view.center[1]];
  };
  const trace = (points: Point3[]) => {
    g.beginPath();
    for (const q of points) g.lineTo(...at(q));
  };
  const flat = (u0: number, u1: number, y0: number, y1: number, z = 0) => {
    trace([
      [u0, y0, z],
      [u1, y0, z],
      [u1, y1, z],
      [u0, y1, z],
    ]);
    g.closePath();
  };
  const face = (points: Point3[], fill: string, shade: number) => {
    const s = points.map(at);
    const area = s.reduce((sum, [x, y], i) => {
      const [nx, ny] = s[(i + 1) % s.length]!;
      return sum + x * ny - nx * y;
    }, 0);
    // Faces on the far side run the other way around on the screen.
    if (area <= 0) return;
    trace(points);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.fillStyle = `rgb(0 0 0 / ${shade})`;
    g.fill();
  };
  /** Every part of the machine is a shape that runs along the ruler. */
  const bar = (profile: Profile, u0: number, u1: number, name: string, alpha = 1) => {
    const fill = color(name);
    g.globalAlpha = alpha;
    profile.forEach(([y, z], i) => {
      const [ny, nz] = profile[(i + 1) % profile.length]!;
      const facingUp = Math.max(0, (y - ny) / Math.hypot(ny - y, nz - z));
      const points: Point3[] = [
        [u0, y, z],
        [u0, ny, nz],
        [u1, ny, nz],
        [u1, y, z],
      ];
      face(points, fill, 0.26 * (1 - facingUp));
    });
    const side = (u: number) => profile.map(([y, z]): Point3 => [u, y, z]);
    face(side(u0).reverse(), fill, 0.34);
    face(side(u1), fill, 0.34);
    g.globalAlpha = 1;
  };
  const label = (text: string, q: Point3, name: string, size = 12, dy = 0) => {
    g.font = `700 ${size}px ${font}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const [x, y] = at(q);
    // A halo, because labels can lie on cut lines.
    if (dy) {
      g.strokeStyle = color('--mat');
      g.lineWidth = 4;
      g.strokeText(text, x, y + dy);
    }
    g.fillStyle = color(name);
    g.fillText(text, x, y + dy);
  };

  // Body, with the two rollers in it.
  bar(box(BODY.front, BODY.back, BODY.bottom, -1), BODY.from, BODY.to, '--body');
  const gapFrom = ROLLER_GAP.at - ROLLER_GAP.width / 2;
  const gapTo = ROLLER_GAP.at + ROLLER_GAP.width / 2;
  g.fillStyle = color('--mute');
  for (const [u0, u1] of [
    [60, gapFrom],
    [gapTo, 710],
  ] as const) {
    flat(u0, u1, ROLLER_Y - 9, ROLLER_Y + 9, -1);
    g.fill();
  }

  // Ruler: the part the blade reaches is lighter.
  g.fillStyle = color('--field');
  flat(p.originRuler, RULER_END_MM, -62, -14, -1);
  g.fill();
  g.strokeStyle = color('--mute');
  g.lineWidth = 1;
  g.beginPath();
  for (let u = 0; u <= RULER_MAX; u += 10) {
    if (view.scale < 0.6 && u % 50) continue;
    g.moveTo(...at([u, -14, -1]));
    g.lineTo(...at([u, u % 100 ? (u % 50 ? -20 : -25) : -32, -1]));
  }
  g.stroke();
  for (let u = 0; u <= RULER_MAX; u += 100) label(format(u / 10), [u, -47, -1], '--ink');

  // Material, with a grid of 1 or 5 cm to judge the free space.
  const u1 = start + p.materialWidth;
  g.fillStyle = color('--mat');
  flat(start, u1, y0, end);
  g.fill();
  if (p.materialLength !== null) {
    g.fillStyle = color('--loose');
    flat(start, u1, Math.max(y0, end - ROLLER_BEHIND_MM), end);
    g.fill();
  }
  const step = view.scale * 10 > 7 ? 10 : 50;
  g.lineWidth = 1;
  g.strokeStyle = color('--mat-grid');
  g.beginPath();
  for (let u = start; u <= u1; u += step) {
    g.moveTo(...at([u, y0, 0]));
    g.lineTo(...at([u, end, 0]));
  }
  for (let y = y0; y <= end; y += step) {
    g.moveTo(...at([start, y, 0]));
    g.lineTo(...at([u1, y, 0]));
  }
  g.stroke();
  g.strokeStyle = color('--ink');
  flat(start, u1, y0, end);
  g.stroke();
  if (p.materialLength === null) bar(circle(end, 26, 26), start, u1, '--mat');

  // Between the rollers a clamp has nothing to press on.
  g.strokeStyle = color('--bad');
  g.setLineDash([4, 3]);
  flat(gapFrom, gapTo, ROLLER_Y - 16, ROLLER_Y + 16);
  g.stroke();
  g.setLineDash([]);

  // Rail and ends. See-through, and drawn before the design, so they never hide it.
  bar(box(20, 38, 55, 80), BODY.from, BODY.to, '--body', 0.4);
  bar(box(BODY.front, BODY.back, BODY.bottom, BODY.top), BODY.from, BODY.from + 75, '--body', 0.85);
  bar(box(BODY.front, BODY.back, BODY.bottom, BODY.top), BODY.to - 75, BODY.to, '--body', 0.85);

  for (const u of p.clamps) {
    bar(circle(ROLLER_Y, 10, 10), u - CLAMP_WIDTH_MM / 2, u + CLAMP_WIDTH_MM / 2, '--clamp');
    bar(box(ROLLER_Y - 5, ROLLER_Y + 5, 20, 55), u - 5, u + 5, '--clamp');
  }

  const headU = p.head ? p.originRuler + p.head[0] : start;
  bar(box(-14, 8, 12, 60), headU - 12, headU + 12, '--ink', 0.75);
  g.strokeStyle = color('--ink');
  g.lineWidth = 2;
  trace([
    [headU, 0, 12],
    [headU, 0, 0],
  ]);
  g.stroke();

  // Cut lines, on top of everything they would be hidden by.
  const onMaterial = ([across, along]: Point) => at([start + across, y0 + along, 0]);
  g.strokeStyle = color('--blade');
  g.lineWidth = 1.5;
  g.lineJoin = 'round';
  for (const path of p.job?.paths ?? []) stroke(g, path, onMaterial);

  g.strokeStyle = color('--focus');
  g.lineWidth = 1;
  g.beginPath();
  if (guides.x !== undefined) {
    const u = start + p.margin + guides.x;
    g.moveTo(...at([u, y0, 0]));
    g.lineTo(...at([u, end, 0]));
  }
  if (guides.y !== undefined) {
    const y = y0 + p.margin + guides.y;
    g.moveTo(...at([start, y, 0]));
    g.lineTo(...at([u1, y, 0]));
  }
  g.stroke();
  g.lineWidth = 1.5;

  const selected = p.objects.length > 1 && p.objects.find((o) => o.id === p.selectedId);
  if (selected) {
    const b = boxOf(selected, p.margin);
    g.strokeStyle = color('--focus');
    flat(start + b.x, start + b.x + b.w, y0 + b.y, y0 + b.y + b.h);
    g.stroke();
  }

  for (const u of p.clamps) label(`${format(u / 10)} cm`, [u, ROLLER_Y, 55], '--clamp', 14, -20);
  label('Celah roller', [ROLLER_GAP.at, -72, -1], '--bad', 11);
}

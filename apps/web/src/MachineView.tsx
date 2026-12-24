import { bounds, type Job, type Point } from '@jinka/core';
import { memo, useEffect, useRef, useState } from 'react';
import { type Camera, type Point3, project, unproject, type View } from './camera';
import { BODY, createMachineScene, type MachineLayout, type MachineScene, PIVOT } from './machineScene';
import { ROLLER_BEHIND_MM, ROLLER_GAP } from './settings';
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
/** How the person has turned and moved the picture. Zoom 1 shows the whole machine. */
interface Look extends Camera {
  zoom: number;
  pan: Point;
}
const FRONT: Look = { yaw: -14, pitch: 48, zoom: 1, pan: [0, 0] };
const ABOVE: Look = { ...FRONT, yaw: 0, pitch: 90 };
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** The machine to scale across: where the material, the objects and the clamps are. The design is drawn on top. */
export const MachineView = memo(function MachineView(props: MachineViewProps) {
  const [look, setLook] = useState(FRONT);
  const [hasWebGL, setHasWebGL] = useState(true);
  const picture = useRef<HTMLCanvasElement>(null);
  const machine = useRef<MachineScene | null>(null);
  const { originRuler, materialWidth, materialLength } = props;
  const start = originRuler + props.origin[0];
  // A roll goes on behind the design; a sheet has its own end.
  const used = props.job ? bounds(props.job.paths) : null;
  // The blade only goes left and right. Along the feed it is the material that moves.
  const front = props.head ? props.origin[1] - props.head[1] : 0;
  const end = front + (materialLength ?? Math.max(320, (used ? used.y + used.h : 0) + 80));

  const canvas = useObjectCanvas<View>(props, {
    fit(w, h) {
      const { from, to, back, bottom, top } = BODY;
      const corners = [from, to].flatMap((u) =>
        [
          [BODY.front, bottom],
          [BODY.front, 0],
          [back, bottom],
          [back, top],
          [front, 0],
          [end, 0],
          [end, materialLength === null ? 60 : 0],
        ].map(([y, z]) => project(look, [u - PIVOT, y!, z!])),
      );
      const b = bounds([{ pts: corners }]);
      const scale = Math.min((w - 40) / b.w, (h - 130) / b.h) * look.zoom;
      const [x, y] = middleOf(w, h);
      return {
        camera: look,
        scale,
        center: [x + look.pan[0] - (b.x + b.w / 2) * scale, y + look.pan[1] - (b.y + b.h / 2) * scale],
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
    draw(pen, view) {
      const layout: MachineLayout = {
        originRuler,
        headU: props.head ? originRuler + props.head[0] : start,
        start,
        materialWidth,
        front,
        end,
        isRoll: materialLength === null,
        clamps: props.clamps,
        step: view.scale * 10 > 7 ? 10 : 50,
      };
      if (hasWebGL)
        try {
          machine.current ??= createMachineScene(picture.current!);
          const theme = pen.color('--body') + pen.color('--mat');
          machine.current.render(layout, view, pen.w, pen.h, { theme, color: pen.color, font: pen.font });
        } catch {
          setHasWebGL(false);
        }
      draw(pen, view, props, start, front, end);
    },
    onTurn: (dx, dy) =>
      setLook((l) => ({
        ...l,
        yaw: clamp(l.yaw - dx * 0.3, -60, 60),
        pitch: clamp(l.pitch + dy * 0.3, 20, 90),
      })),
  });

  useEffect(
    () => () => {
      machine.current?.dispose();
      machine.current = null;
    },
    [],
  );
  // Not onWheel: React listens passively, and then the page scrolls too.
  useEffect(() => {
    const element = canvas.ref.current!;
    const zoom = (e: WheelEvent) => {
      e.preventDefault();
      const { left, top, width, height } = element.getBoundingClientRect();
      const [x, y] = middleOf(width, height);
      const from = [e.clientX - left - x, e.clientY - top - y] as const;
      setLook((l) => {
        // Pinching on a trackpad arrives as a wheel with ctrlKey, in smaller steps.
        const next = clamp(l.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), 1, 8);
        const k = next / l.zoom;
        // What is under the pointer stays there.
        const pan = ([0, 1] as const).map((i) => from[i] - (from[i] - l.pan[i]) * k) as Point;
        return { ...l, zoom: next, pan: next === 1 ? [0, 0] : pan };
      });
    };
    element.addEventListener('wheel', zoom, { passive: false });
    return () => element.removeEventListener('wheel', zoom);
  }, [canvas.ref]);

  return (
    <>
      <canvas ref={picture} className="preview" />
      <canvas
        {...canvas}
        className="preview machine-view"
        role="img"
        aria-label="Letak bahan, objek, dan klip di mesin"
      />
      <div className="camera">
        <button type="button" onClick={() => setLook(FRONT)}>
          Dari depan
        </button>
        <button type="button" onClick={() => setLook(ABOVE)}>
          Dari atas
        </button>
        <p className="hint">
          {hasWebGL
            ? 'Tarik latar untuk memutar, gulir untuk memperbesar, tarik objek untuk menggeser. Skala sesuai penggaris; bentuk mesin hanya perkiraan.'
            : 'Browser ini tidak bisa menampilkan mesinnya karena WebGL mati. Letak desain dan klip tetap benar.'}
        </p>
      </div>
    </>
  );
});

/** A little lower than the middle, below the message. */
const middleOf = (w: number, h: number): Point => [w / 2, h / 2 + 10];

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

  // Also without WebGL the edge of the material is there.
  const u1 = start + p.materialWidth;
  g.lineWidth = 1;
  g.strokeStyle = color('--mute');
  flat(start, u1, y0, end);
  g.stroke();

  // Between the rollers a clamp has nothing to press on.
  g.strokeStyle = color('--bad');
  g.setLineDash([4, 3]);
  g.lineWidth = 1.5;
  const half = ROLLER_GAP.width / 2;
  flat(ROLLER_GAP.at - half, ROLLER_GAP.at + half, ROLLER_BEHIND_MM - 14, ROLLER_BEHIND_MM + 14);
  g.stroke();
  g.setLineDash([]);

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

  for (const u of p.clamps) label(`${format(u / 10)} cm`, [u, ROLLER_BEHIND_MM, 40], '--clamp', 14, -18);
  label('Celah roller', [ROLLER_GAP.at, ROLLER_BEHIND_MM, 0], '--bad', 12, 28);
}

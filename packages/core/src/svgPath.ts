import type { Path, Point } from './geometry';

const COMMAND = /([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g;
const NUMBER = /^[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/;
const ARC_FLAG = /^[\s,]*([01])/;
const ARG_COUNT: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 };

/** Splits arguments into complete groups. Arc flags may be packed ("a1 1 0 01.5.5"), so they are read one by one. */
function readArgs(source: string, count: number, isArc: boolean): number[][] {
  const groups: number[][] = [];
  let rest = source;
  while (true) {
    const group: number[] = [];
    for (let i = 0; i < count; i++) {
      const match = (isArc && (i === 3 || i === 4) ? ARC_FLAG : NUMBER).exec(rest);
      if (!match) return groups;
      group.push(Number(match[1]));
      rest = rest.slice(match[0].length);
    }
    groups.push(group);
  }
}

/** Flattens an SVG path to polylines. `tolerance` is in the units of the path itself. */
export function parsePath(d: string, tolerance: number): Path[] {
  const out: Path[] = [];
  let current: Path | null = null;
  let [x, y, startX, startY, ctrlX, ctrlY] = [0, 0, 0, 0, 0, 0];
  let prev = '';

  const push = (...pts: Point[]) => {
    if (!current) {
      current = { pts: [[x, y]], closed: false };
      out.push(current);
    }
    current.pts.push(...pts);
  };
  const line = (X: number, Y: number) => {
    push([X, Y]);
    x = X;
    y = Y;
  };
  const curve = (at: (t: number) => Point, length: number) => {
    const n = Math.min(400, Math.max(4, Math.ceil(Math.sqrt(length / tolerance) * 1.2)));
    push(...Array.from({ length: n }, (_, i) => at((i + 1) / n)));
  };
  const cubic = (a: number, b: number, c: number, e: number, X: number, Y: number) => {
    const [x0, y0] = [x, y];
    curve(
      (t) => {
        const u = 1 - t;
        return [
          u * u * u * x0 + 3 * u * u * t * a + 3 * u * t * t * c + t * t * t * X,
          u * u * u * y0 + 3 * u * u * t * b + 3 * u * t * t * e + t * t * t * Y,
        ];
      },
      Math.hypot(a - x0, b - y0) + Math.hypot(c - a, e - b) + Math.hypot(X - c, Y - e),
    );
    [ctrlX, ctrlY, x, y] = [c, e, X, Y];
  };
  const quad = (a: number, b: number, X: number, Y: number) => {
    const [x0, y0] = [x, y];
    curve(
      (t) => {
        const u = 1 - t;
        return [u * u * x0 + 2 * u * t * a + t * t * X, u * u * y0 + 2 * u * t * b + t * t * Y];
      },
      Math.hypot(a - x0, b - y0) + Math.hypot(X - a, Y - b),
    );
    [ctrlX, ctrlY, x, y] = [a, b, X, Y];
  };
  const arc = (
    rxIn: number,
    ryIn: number,
    angle: number,
    large: number,
    sweep: number,
    X: number,
    Y: number,
  ) => {
    let rx = Math.abs(rxIn);
    let ry = Math.abs(ryIn);
    if (!rx || !ry || (x === X && y === Y)) {
      if (x !== X || y !== Y) line(X, Y);
      return;
    }
    const phi = (angle * Math.PI) / 180;
    const cos = Math.cos(phi);
    const sin = Math.sin(phi);
    const dx = (x - X) / 2;
    const dy = (y - Y) / 2;
    const x1 = cos * dx + sin * dy;
    const y1 = -sin * dx + cos * dy;
    const l = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
    if (l > 1) {
      rx *= Math.sqrt(l);
      ry *= Math.sqrt(l);
    }
    const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
    let k = Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / den));
    if (large === sweep) k = -k;
    const cx1 = (k * rx * y1) / ry;
    const cy1 = (-k * ry * x1) / rx;
    const cx = cos * cx1 - sin * cy1 + (x + X) / 2;
    const cy = sin * cx1 + cos * cy1 + (y + Y) / 2;
    const from = Math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx);
    let turn = Math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx) - from;
    if (sweep && turn < 0) turn += 2 * Math.PI;
    if (!sweep && turn > 0) turn -= 2 * Math.PI;
    curve(
      (t) => {
        if (t === 1) return [X, Y];
        const a = from + turn * t;
        const u = rx * Math.cos(a);
        const v = ry * Math.sin(a);
        return [cos * u - sin * v + cx, sin * u + cos * v + cy];
      },
      Math.abs(turn) * Math.max(rx, ry) * Math.max(1, Math.abs(turn)),
    );
    x = X;
    y = Y;
  };

  for (const [, letter = '', rawArgs = ''] of d.matchAll(COMMAND)) {
    const command = letter.toUpperCase();
    const relative = letter !== command;
    if (command === 'Z') {
      if (current) (current as Path).closed = true;
      current = null;
      x = startX;
      y = startY;
      prev = 'Z';
      continue;
    }
    readArgs(rawArgs, ARG_COUNT[command]!, command === 'A').forEach((args, i) => {
      const a = args as [number, number, number, number, number, number, number];
      const ox = relative ? x : 0;
      const oy = relative ? y : 0;
      if (command === 'M' && i === 0) {
        current = null;
        x = startX = a[0] + ox;
        y = startY = a[1] + oy;
      } else if (command === 'M' || command === 'L') line(a[0] + ox, a[1] + oy);
      else if (command === 'H') line(a[0] + ox, y);
      else if (command === 'V') line(x, a[0] + oy);
      else if (command === 'C') cubic(a[0] + ox, a[1] + oy, a[2] + ox, a[3] + oy, a[4] + ox, a[5] + oy);
      else if (command === 'S') {
        const smooth = prev === 'C' || prev === 'S';
        cubic(
          smooth ? 2 * x - ctrlX : x,
          smooth ? 2 * y - ctrlY : y,
          a[0] + ox,
          a[1] + oy,
          a[2] + ox,
          a[3] + oy,
        );
      } else if (command === 'Q') quad(a[0] + ox, a[1] + oy, a[2] + ox, a[3] + oy);
      else if (command === 'T') {
        const smooth = prev === 'Q' || prev === 'T';
        quad(smooth ? 2 * x - ctrlX : x, smooth ? 2 * y - ctrlY : y, a[0] + ox, a[1] + oy);
      } else arc(a[0], a[1], a[2], a[3], a[4], a[5] + ox, a[6] + oy);
      prev = command;
    });
  }
  return out;
}

export type SvgShape =
  | { type: 'path'; d: string }
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'polyline' | 'polygon'; points: Point[] }
  | { type: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { type: 'rect'; x: number; y: number; width: number; height: number; rx: number; ry: number };

export function shapeToPath(s: SvgShape): string {
  switch (s.type) {
    case 'path':
      return s.d;
    case 'line':
      return `M${s.x1} ${s.y1}L${s.x2} ${s.y2}`;
    case 'polyline':
    case 'polygon':
      if (!s.points.length) return '';
      return `M${s.points.map((p) => p.join(' ')).join('L')}${s.type === 'polygon' ? 'Z' : ''}`;
    case 'ellipse': {
      const { cx, cy, rx, ry } = s;
      if (!rx || !ry) return '';
      return `M${cx + rx} ${cy}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}Z`;
    }
    case 'rect': {
      const { x, y, width: w, height: h } = s;
      if (!w || !h) return '';
      const rx = Math.min(s.rx, w / 2);
      const ry = Math.min(s.ry, h / 2);
      if (!rx || !ry) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
      const a = `A${rx} ${ry} 0 0 1 `;
      return (
        `M${x + rx} ${y}H${x + w - rx}${a}${x + w} ${y + ry}V${y + h - ry}${a}${x + w - rx} ${y + h}` +
        `H${x + rx}${a}${x} ${y + h - ry}V${y + ry}${a}${x + rx} ${y}Z`
      );
    }
  }
}

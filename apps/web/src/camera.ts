import type { Point } from '@jinka/core';

/** Degrees. Yaw 0 looks straight from the front, pitch 90 straight from above. */
export interface Camera {
  yaw: number;
  pitch: number;
}
/** To the left along the machine ruler, away from the viewer, and up, in mm from the point the camera turns around. */
export type Point3 = readonly [left: number, back: number, up: number];

/** From the camera to the turning point, in mm. Smaller gives more perspective. */
const DISTANCE = 2200;

const turn = ({ yaw, pitch }: Camera) => {
  const [a, b] = [(yaw * Math.PI) / 180, (pitch * Math.PI) / 180];
  return { cosYaw: Math.cos(a), sinYaw: Math.sin(a), cosPitch: Math.cos(b), sinPitch: Math.sin(b) };
};

/** Screen position with x to the right and y down. In the plane of the turning point 1 is 1 mm. */
export function project(camera: Camera, [left, back, up]: Point3): Point {
  const t = turn(camera);
  const x = -left * t.cosYaw - back * t.sinYaw;
  const y = -left * t.sinYaw + back * t.cosYaw;
  const nearer = up * t.sinPitch - y * t.cosPitch;
  const k = DISTANCE / (DISTANCE - nearer);
  return [x * k, -(y * t.sinPitch + up * t.cosPitch) * k];
}

/** The point at height 0 that is seen at this screen position. */
export function unproject(camera: Camera, [sx, sy]: Point): Point {
  const t = turn(camera);
  const y = (-sy * DISTANCE) / (DISTANCE * t.sinPitch + sy * t.cosPitch);
  const x = (sx * (DISTANCE + y * t.cosPitch)) / DISTANCE;
  return [-(x * t.cosYaw + y * t.sinYaw), -x * t.sinYaw + y * t.cosYaw];
}

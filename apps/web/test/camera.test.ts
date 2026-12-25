import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { aim, place, project, unproject } from '../src/camera';

const cameras = [
  { yaw: 0, pitch: 90 },
  { yaw: -25, pitch: 40 },
  { yaw: 60, pitch: 15 },
];

test('seen from the front: larger ruler numbers are further left, the back is higher up', () => {
  for (const camera of cameras.slice(0, 2)) {
    const [x, y] = project(camera, [0, 0, 0]);
    expect(project(camera, [100, 0, 0])[0]).toBeLessThan(x);
    expect(project(camera, [0, 100, 0])[1]).toBeLessThan(y);
  }
});
test('from above nothing is distorted', () => {
  const [x, y] = project(cameras[0]!, [120, 80, 0]);
  expect(x).toBeCloseTo(-120);
  expect(y).toBeCloseTo(-80);
});
describe('a point on the screen is found back on the material', () => {
  test.each(cameras)('%o', (camera) => {
    for (const point of [
      [0, 0],
      [300, -200],
      [-350, 500],
    ] as const) {
      const found = unproject(camera, project(camera, [...point, 0]));
      expect(found[0]).toBeCloseTo(point[0], 6);
      expect(found[1]).toBeCloseTo(point[1], 6);
    }
  });
});

describe('three.js draws a point where the design is drawn over it', () => {
  test.each(cameras)('%o', (camera) => {
    const [w, h] = [900, 600];
    const view = { camera, scale: 0.8, center: [410, 350] as [number, number] };
    const target = new PerspectiveCamera();
    aim(target, view, w, h);
    for (const point of [
      [0, 0, 0],
      [300, -80, 60],
      [-350, 250, -40],
    ] as const) {
      const seen = new Vector3(...place(point)).project(target);
      const [x, y] = project(camera, point);
      expect(((seen.x + 1) / 2) * w).toBeCloseTo(x * view.scale + view.center[0], 4);
      expect(((1 - seen.y) / 2) * h).toBeCloseTo(y * view.scale + view.center[1], 4);
    }
  });
});

import { describe, expect, test } from 'vitest';
import { project, unproject } from '../src/camera';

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

import type { Point } from '@jinka/core';
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type MeshStandardMaterialParameters,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  Shape,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { aim, type Point3, place, type View } from './camera';
import {
  CLAMP_WIDTH_MM,
  LOOSE_MM,
  ROLLER_BEHIND_MM,
  ROLLER_GAP,
  ROLLER_SMOOTH_MM,
  RULER_END_MM,
} from './settings';

/** Everything in mm: `u` on the ruler of the machine, `y` back from the blade, `z` up from the material. */
export interface MachineLayout {
  originRuler: number;
  /** Where the blade is on the ruler. */
  headU: number;
  /** Right edge of the material. */
  start: number;
  materialWidth: number;
  /** Front and back edge of the material. */
  front: number;
  end: number;
  isRoll: boolean;
  clamps: number[];
  /** Between two lines of the grid on the material. */
  step: number;
}

// Measured: the ruler, the distance to the rollers and their gap, and the width of a clamp. The rest follows a photo.
export const RULER_MAX = 720;
export const BODY = { from: -100, to: 820, front: -92, back: 150, bottom: -88, top: 118 };
/** The camera turns around the middle of the ruler. */
export const PIVOT = RULER_MAX / 2;
/** The apron in front of the blade bends down like a quarter of an ellipse. */
const APRON = { y: -16, z: -62, depth: 66, height: 61 };
const apron = (angle: number): Point => [
  APRON.y - APRON.depth * Math.sin(angle),
  APRON.z + APRON.height * Math.cos(angle),
];
const RULER_ARC = [0.12, 0.86] as const;

const at = (u: number, y: number, z: number): Point3 => [u - PIVOT, y, z];

/** Draws the machine and the material. Throws when the browser has no WebGL. */
export function createMachineScene(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  const scene = new Scene();
  const room = new RoomEnvironment();
  const light = new PMREMGenerator(renderer);
  scene.environment = light.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.42;
  light.dispose();
  const sun = new DirectionalLight('#fff', 1.75);
  sun.position.set(-260, 900, 420);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 1.5;
  Object.assign(sun.shadow.camera, { left: -620, right: 620, top: 620, bottom: -620, near: 100, far: 2200 });
  scene.add(sun);
  const camera = new PerspectiveCamera();
  let parts = new Group();
  let shown = '';

  function clear() {
    parts.traverse((part) => {
      if (!(part instanceof Mesh || part instanceof LineSegments)) return;
      part.geometry.dispose();
      const material = part.material as Material & { map?: CanvasTexture | null };
      material.map?.dispose();
      material.dispose();
    });
    scene.remove(parts);
  }

  return {
    render(layout: MachineLayout, view: View, w: number, h: number, look: Look) {
      const key = JSON.stringify([layout, look.theme]);
      if (key !== shown) {
        clear();
        parts = build(layout, look);
        scene.add(parts);
        shown = key;
      }
      renderer.setPixelRatio(devicePixelRatio || 1);
      renderer.setSize(w, h, false);
      aim(camera, view, w, h);
      renderer.render(scene, camera);
    },
    dispose() {
      clear();
      scene.environment?.dispose();
      room.dispose();
      renderer.dispose();
    },
  };
}
export type MachineScene = ReturnType<typeof createMachineScene>;

interface Look {
  /** Changes whenever `color` gives other answers. */
  theme: string;
  color: (name: string) => string;
  font: string;
}

function build(p: MachineLayout, { color, font }: Look): Group {
  const group = new Group();
  const paint = (name: string, more?: MeshStandardMaterialParameters) =>
    new MeshStandardMaterial({ color: new Color(color(name)), roughness: 0.55, metalness: 0.1, ...more });
  const metal = (tint: string, roughness = 0.32) =>
    new MeshStandardMaterial({ color: tint, metalness: 0.9, roughness });
  const add = (
    geometry: BufferGeometry,
    material: Material,
    position: Point3 = [0, 0, 0],
    isSolid = true,
  ) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...place(position));
    mesh.castShadow = isSolid;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const middle = (a: number, b: number) => (a + b) / 2;
  const block = (
    [u0, u1]: Point,
    [y0, y1]: Point,
    [z0, z1]: Point,
    material: Material,
    radius = 0,
    isSolid = true,
  ) => {
    const size = [u1 - u0, z1 - z0, y1 - y0] as const;
    const geometry = radius ? new RoundedBoxGeometry(...size, 4, radius) : new BoxGeometry(...size);
    return add(geometry, material, at(middle(u0, u1), middle(y0, y1), middle(z0, z1)), isSolid);
  };
  /** A round bar along the ruler. */
  const rod = ([u0, u1]: Point, y: number, z: number, radius: number, material: Material) =>
    add(
      new CylinderGeometry(radius, radius, u1 - u0, 40).rotateZ(Math.PI / 2),
      material,
      at(middle(u0, u1), y, z),
    );
  /** A shape seen from the side, `y` and `z`, that runs along the ruler. */
  const profile = (shape: Shape, [u0, u1]: Point, material: Material, bevel = 0, isSolid = true) =>
    add(
      // Round where the shape is round, and sharp at its corners.
      toCreasedNormals(
        new ExtrudeGeometry(shape, {
          depth: u1 - u0 - 2 * bevel,
          bevelEnabled: bevel > 0,
          bevelSize: bevel,
          bevelThickness: bevel,
          bevelSegments: 5,
          curveSegments: 32,
        }).rotateY(Math.PI / 2),
        0.4,
      ),
      material,
      at(u1 - bevel, 0, 0),
      isSolid,
    );

  // Bed: the apron, a groove for the rollers, and the part behind them.
  const bed = new Shape();
  bed.moveTo(APRON.y, -1);
  bed.lineTo(ROLLER_BEHIND_MM - 7, -1);
  bed.lineTo(ROLLER_BEHIND_MM - 7, -24);
  bed.lineTo(ROLLER_BEHIND_MM + 7, -24);
  bed.lineTo(ROLLER_BEHIND_MM + 7, -1);
  bed.lineTo(120, -1);
  bed.lineTo(120, -76);
  bed.lineTo(APRON.y - APRON.depth, -76);
  for (let i = 24; i > 0; i--) bed.lineTo(...apron((i / 24) * (Math.PI / 2)));
  profile(bed, [-8, RULER_MAX + 8], paint('--body'));

  // The strip under the blade, and the two rollers.
  block([0, RULER_MAX], [-5, 4], [-1.2, -0.4], metal('#d5d9de', 0.45));
  const rollerEnds = [ROLLER_GAP.at - ROLLER_GAP.width / 2, ROLLER_GAP.at + ROLLER_GAP.width / 2] as const;
  for (const span of [
    [8, rollerEnds[0]],
    [rollerEnds[1], RULER_MAX - 8],
  ] as Point[])
    rod(span, ROLLER_BEHIND_MM, -6.4, 6, metal('#c3c8ce', 0.42));
  // Their smooth ends beside the gap.
  for (const span of [
    [rollerEnds[0] - ROLLER_SMOOTH_MM, rollerEnds[0]],
    [rollerEnds[1], rollerEnds[1] + ROLLER_SMOOTH_MM],
  ] as Point[])
    rod(span, ROLLER_BEHIND_MM, -6.4, 6.1, metal('#6d737b', 0.42));

  add(rulerGeometry(), rulerMaterial(p.originRuler, color, font), at(0, 0, 0), false);

  // Ends.
  const cap = new Shape();
  cap.moveTo(-78, -80);
  cap.lineTo(140, -80);
  cap.lineTo(140, 74);
  cap.quadraticCurveTo(136, 108, 100, 108);
  cap.lineTo(74, 108);
  cap.bezierCurveTo(30, 108, 10, 62, -34, 30);
  cap.bezierCurveTo(-70, 4, -86, -30, -84, -70);
  profile(cap, [BODY.from, -8], paint('--body', { roughness: 0.42 }), 9);
  profile(cap, [RULER_MAX + 8, BODY.to], paint('--body', { roughness: 0.42 }), 9);

  // Rail and hood are see-through, so they never hide the material.
  const glass = { transparent: true, depthWrite: false };
  block(
    [-8, RULER_MAX + 8],
    [40, 56],
    [44, 74],
    Object.assign(metal('#dfe3e8'), glass, { opacity: 0.5 }),
    0,
    false,
  );
  const hood = new Shape();
  hood.moveTo(62, 78);
  hood.bezierCurveTo(66, 98, 80, 108, 100, 108);
  hood.quadraticCurveTo(136, 108, 140, 74);
  hood.lineTo(136, 74);
  hood.quadraticCurveTo(132, 104, 100, 104);
  hood.bezierCurveTo(82, 104, 70, 96, 66, 78);
  profile(hood, [-8, RULER_MAX + 8], paint('--body', { ...glass, opacity: 0.22 }), 0, false);

  // Material, with a grid to judge the free space.
  const span: Point = [p.start, p.start + p.materialWidth];
  const sheet = { roughness: 0.62, metalness: 0 };
  block(span, [p.front, p.end], [-0.8, 0], paint('--mat', sheet));
  if (p.isRoll) {
    rod(span, p.end, 26, 26, paint('--mat', sheet));
    rod([span[0] - 6, span[1] + 6], p.end, 26, 13, paint('--clamp', { roughness: 0.9 }));
  } else {
    const held = Math.max(p.front, p.end - LOOSE_MM);
    block(span, [held, p.end], [0, 0.3], paint('--loose', sheet), 0, false);
  }
  const lines: number[] = [];
  const line = (a: Point3, b: Point3) => lines.push(...place(a), ...place(b));
  for (let u = span[0]; u <= span[1]; u += p.step) line(at(u, p.front, 0.6), at(u, p.end, 0.6));
  for (let y = p.front; y <= p.end; y += p.step) line(at(span[0], y, 0.6), at(span[1], y, 0.6));
  group.add(
    new LineSegments(
      new BufferGeometry().setAttribute('position', new Float32BufferAttribute(lines, 3)),
      new LineBasicMaterial({ color: new Color(color('--mat-grid')) }),
    ),
  );

  for (const u of p.clamps) {
    const wheel: Point = [u - CLAMP_WIDTH_MM / 2, u + CLAMP_WIDTH_MM / 2];
    rod(wheel, ROLLER_BEHIND_MM, 8.5, 8, paint('--clamp', { roughness: 0.7 }));
    block([u - 9, u + 9], [ROLLER_BEHIND_MM + 3, ROLLER_BEHIND_MM + 30], [13, 40], paint('--clamp'), 4);
  }

  // Carriage: the cover to the right of the blade holder, as on the machine.
  const u = p.headU;
  const black = { color: '#24272c', roughness: 0.6 };
  block([u - 84, u - 15], [-24, 44], [15, 76], paint('--body', black), 5);
  block([u - 15, u - 12], [-16, 40], [18, 78], metal('#cfd4da'));
  block([u - 12, u + 8], [-8, 12], [18, 44], paint('--body', black), 3);
  const brass = () => metal('#d9a441', 0.28);
  add(new CylinderGeometry(6.5, 6.5, 20, 32), brass(), at(u, 0, 52));
  add(new CylinderGeometry(3, 3, 12, 24), brass(), at(u, 0, 66));
  add(new CylinderGeometry(5, 5, 14, 32), metal('#8d939b'), at(u, 0, 12));
  add(new ConeGeometry(3, 5, 24).rotateX(Math.PI), metal('#eef1f4', 0.2), at(u, 0, 2.5));

  const floor = add(
    new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2),
    new ShadowMaterial({ opacity: 0.16 }),
    at(PIVOT, 0, BODY.bottom),
    false,
  );
  floor.renderOrder = -1;
  return group;
}

/** The part of the apron that carries the ruler. */
function rulerGeometry() {
  const steps = 16;
  const [from, to] = RULER_ARC;
  const [position, uv, index]: [number[], number[], number[]] = [[], [], []];
  for (let i = 0; i <= steps; i++) {
    const [y, z] = apron(from + ((to - from) * i) / steps);
    for (const u of [RULER_MAX, 0]) {
      // A little in front of the apron, so they do not flicker.
      position.push(...place([u, y - 0.4, z + 0.4]));
      uv.push(1 - u / RULER_MAX, 1 - i / steps);
    }
    if (i < steps) index.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** White on black like the real one, in cm. What the blade can reach is marked. */
function rulerMaterial(originRuler: number, color: Look['color'], font: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 4096;
  canvas.height = 280;
  const g = canvas.getContext('2d')!;
  const k = canvas.width / RULER_MAX;
  const x = (u: number) => canvas.width - u * k;
  g.fillStyle = '#101215';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = color('--strong');
  g.fillRect(x(RULER_END_MM), 0, (RULER_END_MM - originRuler) * k, 12);
  g.fillStyle = '#f4f6f8';
  for (let u = 0; u <= RULER_MAX; u += 5)
    g.fillRect(x(u) - 1.5, 24, u % 100 ? 3 : 6, u % 10 ? 26 : u % 50 ? 44 : 66);
  g.font = `700 96px ${font}`;
  g.textBaseline = 'middle';
  for (let u = 0; u <= RULER_MAX; u += 100) {
    g.textAlign = u ? 'center' : 'right';
    g.fillText(String(u / 10), x(u) - (u ? 0 : 10), 190);
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 16;
  return new MeshStandardMaterial({ map, roughness: 0.5 });
}

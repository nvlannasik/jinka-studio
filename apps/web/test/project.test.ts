import { describe, expect, test } from 'vitest';
import { type Project, parseProject, readProject, writeProject } from '../src/project';

// biome-ignore lint/suspicious/noExplicitAny: these tests break the file on purpose.
type Loose = any;
const spec = {
  text: 'Budi',
  letterSpacing: 0.1,
  lineHeight: 1.2,
  align: 'center',
  weld: true,
  fontId: 'Punyaku',
  cut: 'both',
  outline: 1.5,
} as const;
const placed = { height: 5, rotate: 90, across: 1.5, along: 0, notes: [] } as const;
const project: Project = {
  objects: [
    {
      ...placed,
      id: 3,
      group: 9,
      file: 'logo.svg',
      width: 10.1,
      paths: [
        {
          closed: true,
          pts: [
            [0, 0],
            [1 / 3, 0],
            [0.1, 5],
          ],
        },
      ],
      box: { x: 0, y: 0, w: 1 / 3, h: 5 },
      notes: ['catatan'],
      svg: {
        art: { source: '<svg xmlns="http://www.w3.org/2000/svg"/>', region: { x: -1, y: 0, w: 3, h: 6 } },
        lines: [
          {
            closed: false,
            pts: [
              [0, 0],
              [1, 2],
            ],
          },
        ],
        cut: 'outline',
        distance: 0.4,
        isColored: true,
      },
    },
    {
      ...placed,
      id: 4,
      file: '',
      width: 2,
      paths: [],
      box: { x: 0, y: 0, w: 2, h: 5 },
      text: { spec, scale: 2 },
      letters: [
        {
          closed: true,
          pts: [
            [0, 0],
            [1, 0],
            [1, 1],
          ],
        },
      ],
      fill: '#ff0000',
      backing: '#ffee00',
    },
    {
      ...placed,
      id: 5,
      file: 'foto.png',
      notes: [],
      width: 2,
      paths: [],
      box: { x: 0, y: 0, w: 2, h: 5 },
      image: {
        data: Uint8Array.of(137, 80, 78, 71),
        mode: 'alpha',
        sensitivity: 0.5,
        scale: 0.08,
        distance: 2,
        speck: 1,
        fillHoles: true,
      },
    },
    {
      ...placed,
      id: 6,
      file: '',
      width: 2,
      paths: [],
      box: { x: 0, y: 0, w: 2, h: 5 },
      rotate: 12.5,
      printOnly: true,
      hidden: true,
      shape: { kind: 'box', radius: 0.5, isLocked: false },
    },
  ],
  mirror: true,
  copies: 4,
  material: {
    materialWidth: 210,
    isSheet: true,
    materialLength: 297,
    margin: 5,
    gap: 3,
    weedBox: true,
    printCut: true,
    hasMarks: true,
  },
  fonts: [{ id: 'Punyaku', name: 'Punyaku', data: Uint8Array.from({ length: 70_000 }, (_, i) => i % 256) }],
};

test('a saved project comes back exactly', () => {
  expect(readProject(writeProject(project))).toEqual(project);
});
test('a project from before the weeding box and printing still opens', () => {
  const old = JSON.parse(writeProject(project));
  delete old.material.weedBox;
  delete old.material.printCut;
  delete old.material.hasMarks;
  expect(readProject(JSON.stringify(old)).material).toMatchObject({
    weedBox: false,
    printCut: false,
    hasMarks: false,
  });
});
test('a text from before the outline is cut as it was', () => {
  const old = JSON.parse(writeProject(project));
  delete old.objects[1].text.spec.cut;
  delete old.objects[1].text.spec.outline;
  expect(readProject(JSON.stringify(old)).objects[1]!.text!.spec).toEqual({
    ...spec,
    cut: 'text',
    outline: 0,
  });
});
test('the browser copy is checked in the same way', () => {
  expect(parseProject(structuredClone(project))).toEqual(project);
});

describe('files that cannot be used', () => {
  const broken = (change: (p: Loose) => void) => () => {
    const copy = JSON.parse(writeProject(project));
    change(copy);
    return readProject(JSON.stringify(copy));
  };
  test('something else', () => {
    expect(() => readProject('bukan json')).toThrow('bukan proyek Jinka Studio');
    expect(() => readProject('{"a":1}')).toThrow('bukan proyek Jinka Studio');
    expect(() => readProject('null')).toThrow('bukan proyek Jinka Studio');
  });
  test('a newer version', () => {
    expect(
      broken((p) => {
        p.version = 99;
      }),
    ).toThrow('versi app yang lebih baru');
  });
  test.each<[string, (p: Loose) => void]>([
    [
      'missing number',
      (p) => {
        p.objects[0].width = null;
      },
    ],
    [
      'size of zero',
      (p) => {
        p.objects[0].width = 0;
      },
    ],
    [
      'negative place',
      (p) => {
        p.objects[0].across = -1;
      },
    ],
    [
      'color with something else in it',
      (p) => {
        p.objects[1].fill = 'url(https://a.b)';
      },
    ],
    [
      'unknown shape',
      (p) => {
        p.objects[3].shape.kind = 'star';
      },
    ],
    [
      'odd turn',
      (p) => {
        p.objects[0].rotate = 400;
      },
    ],
    [
      'point that is no number',
      (p) => {
        p.objects[0].paths[0].pts[1] = ['1', 2];
      },
    ],
    [
      'path without points',
      (p) => {
        p.objects[0].paths[0].pts = [];
      },
    ],
    [
      'too many copies',
      (p) => {
        p.copies = 1e9;
      },
    ],
    [
      'half a copy',
      (p) => {
        p.copies = 1.5;
      },
    ],
    [
      'material without width',
      (p) => {
        p.material.materialWidth = 0;
      },
    ],
    [
      'text that is no text',
      (p) => {
        p.objects[1].text.spec.text = {};
      },
    ],
    [
      'unknown alignment',
      (p) => {
        p.objects[1].text.spec.align = 'x';
      },
    ],
    [
      'font that is not in the file',
      (p) => {
        p.fonts = [];
      },
    ],
  ])('%s', (_name, change) => {
    expect(broken(change)).toThrow('rusak');
  });
  test('machine settings in the file are ignored', () => {
    const read = broken((p) => {
      p.material.init = 'PD9999,9999;';
      p.init = 'x';
    })();
    expect(read.material).toEqual(project.material);
    expect(read).not.toHaveProperty('init');
  });
});

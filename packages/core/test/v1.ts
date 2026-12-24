import { readFileSync } from 'node:fs';

// Runs the pure functions of the proven v1 page, so tests compare against the real thing.
const root = new URL('../../../', import.meta.url);
export const readRepoFile = (path: string) => readFileSync(new URL(path, root), 'utf8');
export const golden = (name: string) => readRepoFile(`reference/golden/${name}`).trim();

const html = readRepoFile('reference/potong-jinka-v1.html');
const source = html
  .slice(html.indexOf('const dist='), html.indexOf('const opts=()'))
  .replace(/^const fmt.*$/m, '');

type V1Path = { pts: [number, number][]; closed: boolean };
interface V1 {
  parsePath(d: string, tol: number): V1Path[];
  clean(paths: V1Path[]): V1Path[];
  bounds(paths: V1Path[]): { x: number; y: number; w: number; h: number };
  layout(design: object, o: object): { paths: V1Path[]; right: number };
  toolpath(p: V1Path, offset: number, overcut: number): [number, number][];
  toHPGL(toolpaths: [number, number][][], o: object): { s: string; mm: number }[];
}
export const v1: V1 = new Function(`${source};return{parsePath,clean,bounds,layout,toolpath,toHPGL}`)();

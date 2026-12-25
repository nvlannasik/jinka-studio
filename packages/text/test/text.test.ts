import { readFileSync } from 'node:fs';
import { areaOf, bounds, type Path } from '@jinka/core';
import { expect, test } from 'vitest';
import { EM_MM, loadFont, type TextOptions, textToPaths } from '../src';

const read = (path: string) => readFileSync(new URL(`../../../apps/web/src/fonts/${path}`, import.meta.url));
const script = loadFont(read('pacifico/Pacifico-Regular.ttf'));
const caps = loadFont(read('bebasneue/BebasNeue-Regular.ttf'));
const plain: TextOptions = { text: '', letterSpacing: 0, lineHeight: 1.2, align: 'left', weld: true };
const run = (font: typeof script, text: string, change: Partial<TextOptions> = {}) =>
  textToPaths(font, { ...plain, text, ...change });
const area = (paths: Path[]) => paths.reduce((sum, p) => sum + areaOf(p), 0);

test('letters have their real size: Bebas Neue capitals are 0.7 em high', () => {
  expect(bounds(run(caps, 'H').paths).h).toBeCloseTo(EM_MM * 0.7, 1);
});

test('text is upright with y pointing down', () => {
  const [dot, quote] = [bounds(run(caps, 'H.').paths), bounds(run(caps, "'").paths)];
  expect(quote.y + quote.h).toBeLessThan(dot.y + dot.h);
  expect(bounds(run(caps, '.').paths).y).toBeGreaterThan(bounds(run(caps, "'").paths).y);
});

test('welding joins the letters of a script font', () => {
  const separate = run(script, 'mum', { weld: false }).paths;
  const joined = run(script, 'mum').paths;
  expect(separate).toHaveLength(3);
  expect(joined).toHaveLength(1);
  expect(area(joined)).toBeLessThan(area(separate));
});

test('holes in letters survive welding', () => {
  expect(run(caps, 'B').paths).toHaveLength(3);
});

test('kerning is applied', () => {
  // Same letters, same first and last: only the pairs in between differ.
  const width = (text: string) => bounds(run(caps, text, { weld: false }).paths).w;
  expect(width('AVAV')).toBeLessThan(width('AAVV') - 1);
});

test('letter spacing is a share of the letter size', () => {
  const width = (letterSpacing: number) => bounds(run(caps, 'HH', { letterSpacing }).paths).w;
  expect(width(0.1) - width(0)).toBeCloseTo(EM_MM * 0.1, 1);
});

test('lines are placed below each other and aligned', () => {
  const first = (align: TextOptions['align']) => {
    const { paths } = run(caps, 'I\nHHHH', { align });
    const all = bounds(paths);
    const top = bounds(paths.filter((p) => bounds([p]).y < all.y + 1));
    return { left: top.x - all.x, right: all.x + all.w - top.x - top.w, all };
  };
  expect(first('left').left).toBeLessThan(2);
  expect(first('right').right).toBeLessThan(2);
  expect(first('center').left).toBeCloseTo(first('center').right, 0);
  expect(first('left').all.h).toBeCloseTo(EM_MM * (0.7 + 1.2), 1);
});

test('letters the font does not have are named, not cut as boxes', () => {
  const { paths, missing } = run(caps, 'A你A你');
  expect(missing).toEqual(['你']);
  expect(paths).toHaveLength(run(caps, 'A').paths.length * 2);
});

test('outlines carry no more points than their precision needs', () => {
  const points = run(script, 'Noval Annasik').paths.reduce((n, p) => n + p.pts.length, 0);
  expect(points).toBeLessThan(4000);
});

test('empty text gives nothing', () => {
  expect(run(caps, ' \n ')).toEqual({ paths: [], missing: [] });
});

test('files that are not usable fonts are refused with a reason', () => {
  expect(() => loadFont(new TextEncoder().encode('bukan font sama sekali'))).toThrow('TTF atau OTF');
  expect(() => loadFont(new TextEncoder().encode('wOF2............'))).toThrow('WOFF');
});

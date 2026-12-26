import type { Box } from '@jinka/core';
import { t } from './i18n';
import { readScale, readViewBox, SVG_NS, sanitize } from './importSvg';

/** An SVG to print as it is. Only ever shown as an image: there browsers run no script and load nothing. */
export interface Art {
  source: string;
  /** The part with something to see, in mm like the imported lines. */
  region: Box;
}
export interface LoadedArt {
  url: string;
  canvas: HTMLCanvasElement;
}

/** Longest side on the screen. The print uses the SVG itself. */
const PIXELS = 2000;
const SEARCH_PIXELS = 1000;
/** Difference between the strongest and the weakest of red, green and blue. Below it looks black, gray or white. */
const COLORFUL = 24;

function parse(source: string): SVGSVGElement {
  // Again on every use, because a project file can come from anywhere too.
  const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
  if (svg.localName !== 'svg') throw new Error(t('Gambar SVG ini tidak bisa dibaca.'));
  sanitize(svg, true);
  return svg as unknown as SVGSVGElement;
}

function toUrl(source: string, region: Box): string {
  const svg = parse(source);
  const unit = readScale(svg);
  // Inside another one, so sizes in percent still count from the original view box.
  const [x, y, w, h] = readViewBox(svg) ?? [0, 0, 1000, 1000];
  for (const [name, value] of Object.entries({ x, y, width: w, height: h })) {
    svg.style.removeProperty(name);
    svg.setAttribute(name, String(value));
  }
  svg.setAttribute('overflow', 'visible');
  const sheet = document.implementation.createDocument(SVG_NS, 'svg');
  const outer = sheet.documentElement;
  const k = 1000 / Math.max(region.w, region.h);
  outer.setAttribute('viewBox', [region.x, region.y, region.w, region.h].map((mm) => mm / unit).join(' '));
  outer.setAttribute('width', String(region.w * k));
  outer.setAttribute('height', String(region.h * k));
  outer.setAttribute('preserveAspectRatio', 'none');
  outer.append(sheet.importNode(svg, true));
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(sheet))}`;
}

async function render(source: string, region: Box, pixels: number): Promise<LoadedArt> {
  const url = toUrl(source, region);
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  const k = pixels / Math.max(region.w, region.h);
  canvas.width = Math.max(1, Math.round(region.w * k));
  canvas.height = Math.max(1, Math.round(region.h * k));
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { url, canvas };
}

const loading = new WeakMap<Art, Promise<LoadedArt>>();
const loaded = new WeakMap<Art, LoadedArt>();
export const loadedArt = (art: Art) => loaded.get(art);

export function loadArt(art: Art): Promise<LoadedArt> {
  const known = loading.get(art) ?? render(art.source, art.region, PIXELS);
  loading.set(art, known);
  known.then(
    (result) => loaded.set(art, result),
    () => {},
  );
  return known;
}

/** Finds what there is to see within `view`, and whether it has colors. */
export async function readArt(text: string, view: Box): Promise<{ art: Art; isColorful: boolean }> {
  const source = new XMLSerializer().serializeToString(parse(text));
  const { canvas } = await render(source, view, SEARCH_PIXELS);
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height);
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  let isColorful = false;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
    if (data[i + 3]! > 128 && Math.max(r, g, b) - Math.min(r, g, b) > COLORFUL) isColorful = true;
  }
  if (x1 < 0) return { art: { source, region: view }, isColorful: false };
  // Two pixels more on every side, so no edge is lost.
  const [px, py] = [view.w / width, view.h / height];
  const region = {
    x: view.x + (x0 - 2) * px,
    y: view.y + (y0 - 2) * py,
    w: (x1 - x0 + 5) * px,
    h: (y1 - y0 + 5) * py,
  };
  return { art: { source, region }, isColorful };
}

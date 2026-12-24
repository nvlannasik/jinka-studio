import { applyMatrix, cleanPaths, type Path, parsePath, type SvgShape, shapeToPath } from '@jinka/core';

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
const MM_PER: Record<string, number> = {
  mm: 1,
  cm: 10,
  in: 25.4,
  pt: 25.4 / 72,
  pc: 25.4 / 6,
  px: 25.4 / 96,
  '': 25.4 / 96,
};
const FLATTEN_MM = 0.02;

export interface ImportedSvg {
  paths: Path[];
  notes: string[];
}

/** Reads an SVG as outlines in mm. Needs a browser: transforms and CSS are resolved by its SVG engine. */
export function importSvg(text: string): ImportedSvg {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const svg = doc.documentElement;
  if (doc.querySelector('parsererror') || svg.localName !== 'svg') {
    throw new Error('File ini bukan SVG yang valid.');
  }
  const notes: string[] = [];
  if (svg.querySelector('text')) {
    notes.push(
      'Ada teks yang belum diubah menjadi kurva, jadi tidak ikut terpotong. Ubah ke curves/path dulu.',
    );
  }
  if (svg.querySelector('image')) {
    notes.push(
      'Ada gambar PNG atau JPG di dalam SVG ini yang diabaikan. Tambahkan gambarnya sebagai file sendiri, nanti diubah menjadi garis potong.',
    );
  }

  sanitize(svg);
  const mmPerUnit = readScale(svg);
  expandUses(svg);
  svg.setAttribute('width', '1000');
  svg.setAttribute('height', '1000');

  // A shadow root keeps the page's CSS away from the drawing, and the drawing's CSS away from the page.
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText =
    'position:fixed;left:0;top:0;width:1000px;height:1000px;visibility:hidden;pointer-events:none;overflow:hidden;z-index:-1';
  document.body.append(host);
  try {
    const root = document.importNode(svg, true) as unknown as SVGSVGElement;
    host.attachShadow({ mode: 'open' }).append(root);
    return { paths: cleanPaths(readOutlines(root, mmPerUnit)), notes };
  } finally {
    host.remove();
  }
}

/** Removes everything that can run script or load something from outside. Only outlines matter here. */
function sanitize(svg: Element) {
  const blocked = 'script,foreignObject,image,feImage,animate,animateTransform,animateMotion,set';
  for (const e of svg.querySelectorAll(blocked)) e.remove();
  for (const e of svg.querySelectorAll('*')) if (e.namespaceURI !== SVG_NS) e.remove();

  const withoutUrls = (css: string) =>
    css
      .replace(/\\/g, '') // escapes can spell "url" without writing it
      .replace(/@import[^;]*;?/gi, '')
      .replace(/(?:url|src|image-set)\([^)]*\)?/gi, 'none');
  for (const e of svg.querySelectorAll('style')) e.textContent = withoutUrls(e.textContent ?? '');
  for (const e of [svg, ...svg.querySelectorAll('*')]) {
    for (const a of [...e.attributes]) {
      if (/^on/i.test(a.name) || (/href$/i.test(a.name) && !a.value.startsWith('#')))
        e.removeAttributeNode(a);
      else if (a.name === 'style' || /url\(/i.test(a.value)) a.value = withoutUrls(a.value);
    }
  }
}

function readScale(svg: Element): number {
  const width = /^\s*([\d.]+)\s*([a-z]*)\s*$/i.exec(svg.getAttribute('width') ?? '');
  const viewBox = (svg.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const mm = width && MM_PER[width[2]!.toLowerCase()];
  if (!mm || viewBox.length !== 4 || !(viewBox[2]! > 0)) return MM_PER.px!;
  return (Number(width[1]) * mm) / viewBox[2]!;
}

/** Turns <use> into plain copies, a few levels deep. */
function expandUses(svg: Element) {
  const doc = svg.ownerDocument;
  for (let pass = 0; pass < 5; pass++) {
    const uses = [...svg.querySelectorAll('use')];
    if (!uses.length || uses.length > 5000) return;
    for (const use of uses) {
      const id = (use.getAttribute('href') || use.getAttributeNS(XLINK_NS, 'href') || '').slice(1);
      const target = id && [...svg.querySelectorAll('[id]')].find((e) => e.id === id);
      if (!target || target.contains(use)) {
        use.remove();
        continue;
      }
      const number = (name: string) => Number.parseFloat(use.getAttribute(name) ?? '') || 0;
      const group = doc.createElementNS(SVG_NS, 'g');
      const transform = use.getAttribute('transform') ?? '';
      group.setAttribute('transform', `${transform} translate(${number('x')} ${number('y')})`);
      let copy = target.cloneNode(true) as Element;
      copy.removeAttribute('id');
      if (copy.localName === 'symbol') {
        const contents = doc.createElementNS(SVG_NS, 'g');
        contents.append(...copy.childNodes);
        copy = contents;
      }
      group.append(copy);
      use.replaceWith(group);
    }
  }
}

function readOutlines(root: SVGSVGElement, mmPerUnit: number): Path[] {
  const toRoot = root.getScreenCTM()!.inverse();
  const out: Path[] = [];
  const selector = 'path,rect,circle,ellipse,line,polyline,polygon';
  for (const e of root.querySelectorAll<SVGGraphicsElement>(selector)) {
    if (e.closest('defs,clipPath,mask,symbol,pattern,marker') || isHidden(e)) continue;
    const ctm = e.getScreenCTM();
    if (!ctm) continue;
    const m = toRoot.multiply(ctm);
    const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) * mmPerUnit || 1;
    const flat = parsePath(shapeToPath(readShape(e)), FLATTEN_MM / scale);
    // Two steps, in the same order as v1, so the result is the same to the last bit.
    const placed = applyMatrix(flat, [m.a, m.b, m.c, m.d, m.e, m.f]);
    out.push(...applyMatrix(placed, [mmPerUnit, 0, 0, mmPerUnit, 0, 0]));
  }
  return out;
}

function isHidden(e: Element): boolean {
  for (let p: Element | null = e; p; p = p.parentElement)
    if (getComputedStyle(p).display === 'none') return true;
  return false;
}

function readShape(e: SVGGraphicsElement): SvgShape {
  if (e instanceof SVGLineElement) {
    return { type: 'line', x1: num(e.x1), y1: num(e.y1), x2: num(e.x2), y2: num(e.y2) };
  }
  if (e instanceof SVGPolylineElement || e instanceof SVGPolygonElement) {
    const points = [...e.points].map((p): [number, number] => [p.x, p.y]);
    return { type: e instanceof SVGPolygonElement ? 'polygon' : 'polyline', points };
  }
  if (e instanceof SVGCircleElement) {
    return { type: 'ellipse', cx: num(e.cx), cy: num(e.cy), rx: num(e.r), ry: num(e.r) };
  }
  if (e instanceof SVGEllipseElement) {
    return { type: 'ellipse', cx: num(e.cx), cy: num(e.cy), rx: num(e.rx), ry: num(e.ry) };
  }
  if (e instanceof SVGRectElement) {
    const rx = num(e.hasAttribute('rx') ? e.rx : e.ry);
    const ry = e.hasAttribute('ry') ? num(e.ry) : rx;
    return { type: 'rect', x: num(e.x), y: num(e.y), width: num(e.width), height: num(e.height), rx, ry };
  }
  return { type: 'path', d: e.getAttribute('d') ?? '' };
}

const num = (length: SVGAnimatedLength) => length.baseVal.value;

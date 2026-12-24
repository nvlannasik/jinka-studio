import { applyMatrix, bounds, cleanPaths, type Path, parsePath, simplify, weld } from '@jinka/core';
import { Blob, Buffer, Face, Feature, Font, shape } from 'harfbuzzjs';

/** Letter size (1 em) that text is made at. The design is scaled afterwards, like an imported SVG. */
export const EM_MM = 50;
// Finer than SVG import, because text is often enlarged a lot after it is made.
const FLATTEN_MM = 0.005;

export interface TextOptions {
  text: string;
  /** Extra space between letters, as a share of the letter size. */
  letterSpacing: number;
  /** Distance between lines, as a multiple of the letter size. */
  lineHeight: number;
  align: 'left' | 'center' | 'right';
  /** Join letters that touch. Otherwise only the parts within one letter are joined. */
  weld: boolean;
}
export interface TextOutlines {
  paths: Path[];
  /** Characters the font has no letter for. */
  missing: string[];
}
export interface TextFont {
  font: Font;
  unitsPerEm: number;
}

export function loadFont(data: Uint8Array): TextFont {
  const signature = String.fromCharCode(...data.subarray(0, 4));
  if (signature.startsWith('wOF')) throw new Error('Font WOFF belum didukung. Pakai file TTF atau OTF.');
  const face = new Face(new Blob(data));
  const isEmpty = face.collectUnicodes().length === 0;
  if (isEmpty) throw new Error('File ini bukan font TTF atau OTF yang bisa dipakai.');
  return { font: new Font(face), unitsPerEm: face.upem };
}

export function textToPaths({ font, unitsPerEm }: TextFont, o: TextOptions): TextOutlines {
  const mm = EM_MM / unitsPerEm;
  const missing = new Set<string>();
  // Joined letter pairs cannot be spaced apart, so they are switched off, as browsers do.
  const features = o.letterSpacing ? [new Feature('liga', 0), new Feature('clig', 0)] : [];

  const lines = o.text.split(/\r?\n/).map((text, row) => {
    const buffer = new Buffer();
    buffer.addText(text.replace(/\t/g, ' '));
    buffer.guessSegmentProperties();
    shape(font, buffer, features);
    const positions = buffer.getGlyphPositions();
    let x = 0;
    return buffer.getGlyphInfos().map((glyph, i): Path[] => {
      const { xAdvance, xOffset, yOffset } = positions[i]!;
      const at = x;
      x += xAdvance * mm + o.letterSpacing * EM_MM;
      if (glyph.codepoint === 0) {
        missing.add(String.fromCodePoint(text.codePointAt(glyph.cluster)!));
        return [];
      }
      // Font outlines have y pointing up.
      const outline = parsePath(font.glyphToPath(glyph.codepoint), FLATTEN_MM / mm);
      const y = row * o.lineHeight * EM_MM - yOffset * mm;
      return cleanPaths(applyMatrix(outline, [mm, 0, 0, -mm, at + xOffset * mm, y]));
    });
  });

  // Lines are aligned by what is visible, not by the invisible space around letters.
  const boxes = lines.map((glyphs) => bounds(glyphs.flat()));
  const widest = Math.max(0, ...boxes.map((b) => b.w).filter(Number.isFinite));
  const share = { left: 0, center: 0.5, right: 1 }[o.align];
  const glyphs = lines.flatMap((line, i) => {
    const { x, w } = boxes[i]!;
    return line.map((paths) => applyMatrix(paths, [1, 0, 0, 1, (widest - w) * share - x, 0]));
  });
  const joined = o.weld ? weld(glyphs.flat()) : glyphs.flatMap(weld);
  const paths = joined.map((p) => ({
    closed: true,
    pts: simplify([...p.pts, p.pts[0]!], FLATTEN_MM).slice(0, -1),
  }));
  return { paths: paths.filter((p) => p.pts.length > 2), missing: [...missing] };
}

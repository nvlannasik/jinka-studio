import type { TextFont, TextOptions, TextOutlines } from '@jinka/text';
import { useEffect, useRef, useState } from 'react';
import { BUILT_IN_FONTS, type FontChoice } from './fonts';

export interface TextSpec extends TextOptions {
  fontId: string;
}

const START: TextSpec = {
  text: 'Nama',
  fontId: BUILT_IN_FONTS[0]!.id,
  letterSpacing: 0,
  lineHeight: 1.2,
  align: 'center',
  weld: true,
};
const loaded = new WeakMap<FontChoice, TextFont>();

/** Turns the text into outlines whenever it changes. Does nothing until `active`, so SVG users load no font engine. */
export function useTextDesign(active: boolean, onError: (e: unknown) => void) {
  const [spec, setSpec] = useState(START);
  const [fonts, setFonts] = useState(BUILT_IN_FONTS);
  const [outlines, setOutlines] = useState<TextOutlines | null>(null);
  const report = useRef(onError);
  report.current = onError;

  const choice = fonts.find((f) => f.id === spec.fontId)!;
  useEffect(() => {
    if (!active) return;
    let stale = false;
    const update = async () => {
      const { loadFont, textToPaths } = await import('@jinka/text');
      const font = loaded.get(choice) ?? loadFont(await choice.load());
      loaded.set(choice, font);
      if (!stale) setOutlines(textToPaths(font, spec));
    };
    update().catch((e) => {
      if (!stale) report.current(e);
    });
    return () => {
      stale = true;
    };
  }, [active, choice, spec]);

  return {
    spec,
    fonts,
    outlines,
    change: (change: Partial<TextSpec>) => setSpec((s) => ({ ...s, ...change })),
    /** A font with the same id is replaced. */
    addFonts: (added: FontChoice[]) =>
      setFonts((all) => [...all.filter((f) => !added.some((a) => a.id === f.id)), ...added]),
  };
}

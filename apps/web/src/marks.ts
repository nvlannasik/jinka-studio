import { MARK_ARM_MM, marksFor, type Point, type RegisterProblem } from '@jinka/core';
import { printBoxOf } from './colors';
import type { Text } from './i18n';
import type { Settings } from './settings';
import type { DesignObject } from './useDesign';

/** In the order of `marksFor`, as seen from the front of the machine. */
export const MARK_PLACES = ['kanan depan', 'kiri depan', 'kanan belakang'] as const;
/** Sheets were printed with their marks this far from the end, so it must not change. */
const MARKS_END_MM = 20;
export const marksOn = (s: Settings) => marksFor(s.materialWidth, s.materialLength - MARKS_END_MM);

export const REGISTER_PROBLEMS: Record<RegisterProblem, Text> = {
  order: 'Urutan tandanya terbalik. Mulai dari kanan depan, lalu kiri depan, lalu kanan belakang.',
  scale:
    'Jarak antar-tanda berbeda lebih dari 10% dari desain. Pastikan ukuran bahan benar dan lembar dicetak dengan skala 100%.',
  turned: 'Lembar miring lebih dari 10°. Pasang lebih lurus.',
  moved: 'Tandanya tercatat terlalu jauh dari tempatnya.',
  skewed: 'Letak ketiga tanda tidak saling cocok, jadi ada yang salah catat.',
};

/** Whether something would be printed over a mark. `places` tells how far each copy lies from the first. */
export function coversMark(
  objects: DesignObject[],
  places: Point[],
  mirror: boolean,
  margin: number,
  bleed: number,
  marks: Point[],
) {
  const reach = MARK_ARM_MM + Math.max(1, bleed);
  return objects.some((object) => {
    const { x, y, w, h } = printBoxOf(object, mirror, margin);
    return places.some(([dx, dy]) =>
      marks.some(
        ([mx, my]) =>
          mx > x + dx - reach && mx < x + dx + w + reach && my > y + dy - reach && my < y + dy + h + reach,
      ),
    );
  });
}

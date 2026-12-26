import type { EncodeError } from '@jinka/core';
import { locale, t, tKnown } from './i18n';
import type { LengthUnit } from './settings';

export const format = (n: number, digits = 1) =>
  n.toLocaleString(locale(), { maximumFractionDigits: digits });

/** Lengths are kept in mm and shown in the unit chosen by the user. */
export const mmPer = (unit: LengthUnit) => (unit === 'mm' ? 1 : 10);
export const formatLength = (mm: number, unit: LengthUnit) => format(mm / mmPer(unit), 2);
export const withUnit = (mm: number, unit: LengthUnit) => `${formatLength(mm, unit)} ${unit}`;

export const messageOf = (e: unknown) => tKnown(e instanceof Error ? e.message : String(e));

/** What runs out first in each direction. */
export interface Limits {
  width: 'material' | 'machine';
  length: 'material' | 'machine';
}

export function explainProblem(e: EncodeError, unit: LengthUnit, limits: Limits): string {
  switch (e.code) {
    case 'before-origin':
      return t('Ada garis sebelum tepi bahan. Tambah jarak dari tepi bahan, misalnya jadi {length}.', {
        length: withUnit(5, unit),
      });
    case 'beyond-width':
      return limits.width === 'material'
        ? t('Desain lebih lebar dari bahan. Kecilkan, putar, atau periksa lebar bahan.')
        : t(
            'Desain melewati jangkauan mesin di sisi kiri. Kecilkan, putar, atau geser awal potong ke kanan.',
          );
    case 'beyond-length':
      return limits.length === 'material'
        ? t('Desain lebih panjang dari bahan. Kecilkan, kurangi jumlahnya, atau periksa panjang bahan.')
        : t('Desain melewati batas 5 meter di arah gulungan. Kurangi jumlahnya.');
    case 'invalid-number':
      return t('Ada ukuran yang tidak bisa dihitung. Periksa ukuran desain dan unit per mm.');
    case 'unsafe-init':
      return t(
        'Perintah awal hanya boleh berisi IN, DF, PA, SP, VS, atau FS, masing-masing diakhiri titik koma.',
      );
  }
}

export function formatDuration(seconds: number): string {
  return seconds < 90
    ? t('{n} detik', { n: Math.ceil(seconds) })
    : t('{n} menit', { n: Math.ceil(seconds / 60) });
}

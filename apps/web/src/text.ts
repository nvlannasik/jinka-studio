import type { EncodeError } from '@jinka/core';
import type { LengthUnit } from './settings';

export const format = (n: number, digits = 1) => n.toLocaleString('id-ID', { maximumFractionDigits: digits });

/** Lengths are kept in mm and shown in the unit chosen by the user. */
export const mmPer = (unit: LengthUnit) => (unit === 'mm' ? 1 : 10);
export const formatLength = (mm: number, unit: LengthUnit) => format(mm / mmPer(unit), 2);

/** What runs out first in each direction. */
export interface Limits {
  width: 'material' | 'machine';
  length: 'material' | 'machine';
}

export function explainProblem(e: EncodeError, unit: LengthUnit, limits: Limits): string {
  switch (e.code) {
    case 'before-origin':
      return `Ada garis sebelum tepi bahan. Tambah jarak dari tepi bahan, misalnya jadi ${formatLength(5, unit)} ${unit}.`;
    case 'beyond-width':
      return limits.width === 'material'
        ? 'Desain lebih lebar dari bahan. Kecilkan, putar, atau periksa lebar bahan.'
        : 'Desain melewati jangkauan mesin di sisi kiri. Kecilkan, putar, atau geser awal potong ke kanan.';
    case 'beyond-length':
      return limits.length === 'material'
        ? 'Desain lebih panjang dari bahan. Kecilkan, kurangi jumlahnya, atau periksa panjang bahan.'
        : 'Desain melewati batas 5 meter di arah gulungan. Kurangi jumlahnya.';
    case 'invalid-number':
      return 'Ada ukuran yang tidak bisa dihitung. Periksa ukuran desain dan unit per mm.';
    case 'unsafe-init':
      return 'Perintah awal hanya boleh berisi IN, DF, PA, SP, VS, atau FS, masing-masing diakhiri titik koma.';
  }
}

export function formatDuration(seconds: number): string {
  return seconds < 90 ? `${Math.ceil(seconds)} detik` : `${Math.ceil(seconds / 60)} menit`;
}

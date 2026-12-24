import type { EncodeError } from '@jinka/core';

export const format = (n: number, digits = 1) => n.toLocaleString('id-ID', { maximumFractionDigits: digits });

/** Lengths are kept in mm and shown in cm. */
export const formatCm = (mm: number) => format(mm / 10, 2);

export function explainProblem(e: EncodeError): string {
  switch (e.code) {
    case 'before-origin':
      return 'Ada garis sebelum titik nol. Tambah jarak dari titik nol, misalnya jadi 0,5 cm.';
    case 'beyond-width':
      return 'Desain melewati area potong. Kecilkan, putar, atau geser awal potong.';
    case 'beyond-length':
      return 'Desain melewati batas 5 meter di arah gulungan. Kurangi jumlahnya.';
    case 'invalid-number':
      return 'Ada ukuran yang tidak bisa dihitung. Periksa ukuran desain dan unit per mm.';
    case 'unsafe-init':
      return 'Perintah awal hanya boleh berisi IN, DF, PA, SP, VS, atau FS, masing-masing diakhiri titik koma.';
  }
}

export function formatDuration(seconds: number): string {
  return seconds < 90 ? `${Math.ceil(seconds)} detik` : `${Math.ceil(seconds / 60)} menit`;
}

import type { EncodeError } from '@jinka/core';

export const format = (n: number, digits = 1) => n.toLocaleString('id-ID', { maximumFractionDigits: digits });

export function explainProblem(e: EncodeError): string {
  const mm = format(e.mm ?? 0);
  switch (e.code) {
    case 'before-origin':
      return `Ada garis ${format(-(e.mm ?? 0), 2)} mm sebelum titik nol. Tambah jarak dari titik nol, minimal sebesar offset pisau.`;
    case 'beyond-width':
      return `Desain sampai ${mm} mm, melewati area potong. Kecilkan, putar, atau geser awal potong.`;
    case 'beyond-length':
      return `Desain sampai ${mm} mm di arah gulungan, melewati batas 5 meter. Kurangi jumlahnya.`;
    case 'invalid-number':
      return 'Ada ukuran yang tidak bisa dihitung. Periksa ukuran desain dan unit per mm.';
    case 'unsafe-init':
      return 'Perintah awal hanya boleh berisi IN, DF, PA, SP, VS, atau FS, masing-masing diakhiri titik koma.';
  }
}

export function formatDuration(seconds: number): string {
  return seconds < 90 ? `${Math.ceil(seconds)} detik` : `${Math.ceil(seconds / 60)} menit`;
}

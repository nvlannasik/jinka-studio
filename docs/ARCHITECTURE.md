# Usulan arsitektur

Ini usulan awal, belum disetujui Noval. Konfirmasi sebelum Fase 0.

- Monorepo pnpm, TypeScript strict
- `packages/core`: geometri dan HPGL, tanpa DOM, Vitest
- `packages/transport`: antarmuka `MachineLink { write, close }` dengan implementasi WebUSB, WebSerial, Mock, dan nanti Pi
- `apps/web`: React + Vite, bisa dipasang sebagai PWA. State dengan undo/redo, kanvas interaktif, proyek disimpan di IndexedDB
- `apps/agent` (Fase 5): Fastify di Raspberry Pi, antrean job, SQLite, menulis ke mesin

WebUSB hanya aktif di konteks aman: `localhost` atau HTTPS, di Chrome/Edge. HP tidak bisa membuka mesin yang tercolok ke Pi lewat WebUSB, jadi HP selalu lewat agent.

## Batas modul core
`import (svg/teks/gambar) -> Shape[] -> layout -> registrasi (affine) -> toolpath (offset, overcut) -> encode (HPGL)`

Transform registrasi harus diterapkan SEBELUM kompensasi pisau, karena offset pisau adalah jarak fisik.

## Koordinat
Dokumen memakai (x kanan, y bawah) dan tampil tegak seperti dilihat dari depan mesin. Nol mesin ada di kanan bawah layar, jadi konversinya rotasi 180 derajat, bukan cermin:
`HPGL_Y = (nolX - x) * unit`, `HPGL_X = (nolY - y) * unit`.
v1 menaruh nol di kiri atas dokumen dan memutar pratinjaunya, jadi golden file perlu dibandingkan pada hasil setelah transform ini.

## Library yang layak dinilai
- Font ke kurva: opentype.js. Font sistem: Local Font Access API di Chrome desktop, dengan fallback unggah font
- Gabung huruf (weld) dan garis tepi: clipper-lib atau port Clipper2
- Trace: marching squares di Web Worker
Periksa lisensi dan status pemeliharaannya saat memilih.

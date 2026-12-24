# Jinka Studio

Web app untuk mesin cutting sticker Jinka Pro 721: buka SVG, atur susunan, lalu potong langsung dari browser.

## Mulai
```bash
npm install -g pnpm   # sekali saja
pnpm install
pnpm dev              # buka http://localhost:5173 di Chrome atau Edge
```

## Pasang sebagai aplikasi
```bash
pnpm app              # membuka http://localhost:4721 di browser bawaan
```
1. Kalau yang terbuka bukan Chrome atau Edge, salin alamatnya ke sana.
2. Klik ikon pasang di ujung kanan kolom alamat.
3. Hentikan `pnpm app` dengan Ctrl+C. Aplikasinya tetap bisa dibuka seperti aplikasi lain, juga tanpa internet.

Setelah kode berubah, jalankan `pnpm app` lagi dan buka aplikasinya. Kalau ikon "Versi baru siap" muncul, tutup semua jendela Jinka Studio, lalu buka lagi.

Desain dan setelan di alamat 5173 tidak ikut pindah. Simpan desainnya sebagai berkas `.jinka`, lalu buka di aplikasi.

Tanpa mesin: pilih Pengaturan mesin, Koneksi, Simulasi.

## Isi
- `CLAUDE.md`: konteks dan aturan yang dibaca Claude Code
- `packages/core`: geometri, toolpath, dan encoder HPGL (fungsi murni)
- `packages/transport`: WebUSB, Web Serial, simulator, dan pengiriman bertahap
- `apps/web`: tampilan (React + Vite)
- `docs/`: fakta mesin, arsitektur, roadmap
- `reference/`: v1 yang sudah jalan, contoh output HPGL, dan mesin tiruan untuk tes
- `samples/`: SVG contoh

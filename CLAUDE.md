# Jinka Studio

Web app modern untuk mesin cutting sticker Jinka Pro 721: desain, trace gambar, susun, lalu potong langsung dari browser. Pemilik: Noval (DevOps, Mac Apple Silicon, punya Raspberry Pi). UI dan jawaban dalam Bahasa Indonesia; kode dan nama variabel dalam bahasa Inggris.

## Baca dulu
- @docs/HARDWARE.md: fakta mesin, mana yang sudah terbukti dan mana yang belum
- docs/ARCHITECTURE.md: usulan stack dan batas modul
- docs/ROADMAP.md: urutan fase dan kriteria selesai
- README.md dan docs/USER_GUIDE.md: dokumentasi untuk umum, dalam bahasa Inggris. Perbarui kalau label atau alur di app berubah
- `reference/potong-jinka-v1.html`: versi yang SUDAH JALAN di mesin asli. Ini acuan perilaku. Jangan diubah.

## Aturan
1. Mesin ini punya pisau dan motor. Jangan pernah mengirim data ke mesin asli tanpa persetujuan Noval untuk pengiriman itu. Tes otomatis selalu memakai mesin tiruan.
2. Port logika dari v1, jangan menulis ulang dari ingatan. HPGL dari versi baru harus sama dengan `reference/golden/` untuk masukan dan setelan yang sama. Kalau sengaja berubah, jelaskan alasannya dan minta tes di mesin.
3. Semua geometri dalam milimeter. Ubah ke unit mesin hanya di encoder HPGL.
4. Logika inti berupa fungsi murni tanpa DOM, dengan unit test. UI tidak boleh menyusun string HPGL sendiri.
5. Tidak ada koordinat negatif atau di luar area potong yang boleh terkirim. Blokir di encoder, bukan hanya di UI.
6. Jangan menganggap hal di bagian "Belum terbukti" HARDWARE.md sebagai fakta. Setelah dites, pindahkan ke bagian terbukti beserta tanggalnya.
7. SVG dari luar harus disanitasi (skrip, event handler, href luar, @import, url()).
8. Kerjakan satu fase, tunjukkan hasilnya, baru lanjut. Commit kecil.

## Perintah
Butuh Node 22+ dan pnpm. Jalankan dari akar repo.
- `pnpm dev`: buka app di http://localhost:5173 (WebUSB butuh Chrome/Edge)
- `pnpm app`: build, lalu buka di http://localhost:4721 untuk dipasang sebagai aplikasi. Setelah terpasang, tidak butuh server
- `pnpm test`: unit test `core` dan `transport`, termasuk golden file dan perbandingan langsung dengan fungsi v1
- `pnpm e2e`: build, lalu tes browser dengan `reference/webusb-mock.js`. Tidak pernah menyentuh mesin asli
- `pnpm lint`, `pnpm format`: Biome
- `pnpm typecheck`, `pnpm build`

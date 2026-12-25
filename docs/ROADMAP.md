# Roadmap

Fitur 1-5 dipilih Noval. Pemakaian: cutting teks/logo vinyl, stiker hasil print, dan polyflex.

## Fase 0: fondasi
Repo, lint, test, CI. Port v1 ke `core` dan `transport`.
Selesai jika: output cocok dengan golden file, semua fitur v1 ada, dan tes huruf F lolos di mesin.

## Fase 1: editor
Teks multi-baris (font bawaan, unggahan, dan sistem), banyak objek SVG, geser/ukur/putar di kanvas, snap, grup, layer, undo/redo, simpan/buka proyek, tema gelap.
Selesai jika: nama dengan font script bisa dibuat, di-weld, dan dipotong tanpa software lain.

## Fase 2: gambar jadi garis potong
Trace PNG/JPG berdasarkan transparansi, area gelap, atau selain warna latar. Garis tepi (outline) dengan jarak dalam mm, buang bintik, isi lubang.
Selesai jika: PNG transparan menjadi stiker dengan garis tepi 2 mm yang mulus.

## Fase 3: produksi
Jumlah dan susun hemat bahan (boleh putar 90 derajat), kotak weeding, lanjut di sisa bahan, preset bahan, estimasi waktu dan panjang bahan.
Polyflex wajib mengingatkan mirror. Angka tekanan/kecepatan preset harus dari hasil tes Noval, jangan mengarang.

## Fase 4: print and cut tanpa sensor
Cetak lembar A4/A3 skala 100% dengan 3 tanda. Geser pisau ke tiap tanda, catat posisinya, hitung transform affine, lalu potong.
Tolak jika transform tidak wajar (terbalik, skala meleset lebih dari 10%, putaran lebih dari 10 derajat). Butuh langkah geser 0,1 mm.
Selesai jika: selisih garis potong terhadap cetakan di bawah 1 mm.

## Fase 5: Raspberry Pi
Ditahan sejak 25 Des 2026: Noval mau fokus ke app dulu. Jangan mulai sebelum diminta.
Agent di Pi yang tercolok ke mesin, antrean, riwayat, status, kirim dari HP. Akses hanya di jaringan rumah dan wajib login.
Mulai dengan systemd atau Docker di satu Pi. Di k3s, pod harus dikunci ke node yang tercolok USB.
Mulai potong tetap butuh konfirmasi bahwa bahan sudah terpasang.

## Fase 6: bahasa Inggris di app
Diminta 26 Des 2026. Dikerjakan sebelum Fase 5. Pilihan bahasa di app, bawaannya tetap Bahasa Indonesia. Semua tombol, petunjuk, dan pesan kesalahan ikut berganti, juga format angka (0,1 atau 0.1).
Selesai jika: seluruh alur bisa dijalankan dalam bahasa Inggris tanpa sisa teks Indonesia, HPGL-nya sama di kedua bahasa, dan USER_GUIDE.md memakai label Inggris.

## Utang (ditunda, bukan dibatalkan)
- **Tes dengan printer asli (Fase 4).** Mencatat tanda dan memotong mengikutinya sudah terbukti di mesin pada 25 Des 2026, dengan lembar yang digambar pulpen (lihat HARDWARE.md). Yang belum: lembar dari printer, karena printer Noval bermasalah. Sampai dites, jangan sebut Fase 4 selesai. Yang dibutuhkan: selisih garis potong terhadap cetakan di sisi kiri, kanan, atas, dan bawah dalam mm.
- **Fakta mesin yang belum dicatat.** Lihat "Belum terbukti" di HARDWARE.md, terutama apakah mesin memakai kecepatan dan tekanan dari app.
- **Tes potong yang belum dicatat hasilnya.** Teks font script yang digabung (syarat selesai Fase 1), PNG dengan garis tepi 2 mm (Fase 2), dan polyflex dengan cermin (Fase 3). Semua sudah lolos tes otomatis; yang belum ada hanya catatan hasil di mesin.
- **Susun hemat belum menghindari tempat yang sudah terpotong** di lembar yang dipakai lagi. Sekarang objek baru digeser sendiri ke tempat kosong.

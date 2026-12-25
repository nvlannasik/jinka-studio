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

## Utang (ditunda, bukan dibatalkan)
- **Tes cetak lalu potong di mesin (Fase 4).** Kodenya sudah ada dan lolos tes dengan mesin tiruan, tetapi kriteria selesainya belum terbukti. Ditunda 25 Des 2026 karena printer Noval bermasalah. Sampai dites, jangan sebut Fase 4 selesai. Sejak 25 Des 2026 warna teks dan bentuk juga ikut dicetak; ketelitiannya sama-sama belum terbukti. Yang dibutuhkan: selisih garis potong terhadap cetakan di sisi kiri, kanan, atas, dan bawah dalam mm. Usul Noval: lembarnya digambar mesin sendiri dengan pulpen ("Gambar dengan pulpen"), lalu dilepas, dipasang agak miring, dan dipotong. Itu membuktikan pencatatan tanda dan hitungannya, tetapi bukan skala dan ketelitian printer.
- **Fakta mesin yang belum dicatat.** Lihat "Belum terbukti" di HARDWARE.md, terutama apakah mesin memakai kecepatan dan tekanan dari app.

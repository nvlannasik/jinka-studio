# Arsitektur

Dipakai sejak Fase 0 (24 Des 2026). PWA sejak 25 Des 2026.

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

`layout()` di `core` melakukan rotasi ini. Akibatnya desain yang sama terpotong terputar 180 derajat dibanding v1, dan tegak seperti di layar. Untuk membandingkan dengan golden file contoh, pakai Putar 180. Tes huruf F tetap memakai koordinat mesin v1, jadi hasilnya sama persis.

## Beda yang disengaja dari v1
- Posisi sebelum titik nol, melewati lebar area, atau lebih dari 5 m di arah gulungan ditolak encoder. v1 menjepit posisi negatif ke nol, sehingga bentuknya berubah, dan tidak memeriksa tes huruf F.
- "Lebar area potong" v1 dipecah dua: lebar bahan, dihitung dari awal potong, dan jangkauan kepala, 69 cm dikurangi posisi Origin di penggaris mesin. Desain harus muat di keduanya. Bahan lembaran juga membatasi panjang (`areaLength`). Geser pisau hanya dibatasi jangkauan.
- Jumlah kolom salinan dihitung dari lebar yang tersisa setelah awal potong digeser. v1 memakai lebar penuh, lalu memblokir hasilnya.
- Salinan juga menyisakan margin di tepi kiri bahan. v1 mengisi sampai tepat di tepi, sehingga kompensasi pisau bisa keluar bahan. Hanya berpengaruh kalau salinan terakhir lebih dekat ke tepi kiri daripada margin.
- "Perintah awal" hanya boleh berisi perintah yang tidak menggerakkan kepala.
- Pengaturan koneksi terkunci selama mesin terhubung.
- Data yang dikirim lebih dulu dibatasi dua hal: jumlah byte (seperti v1) dan 3 detik gerakan. Beberapa byte bisa berarti garis bermeter-meter, dan semua yang sudah terkirim tetap dipotong setelah batal. HPGL-nya sama, hanya waktu pengirimannya yang berbeda.
- Setelah batal, satu perintah angkat pisau (`liftBlade`) dikirim di belakang data terakhir, lalu koneksi ditutup. Kalau mesin tidak menerima data dalam 1 detik, koneksi langsung ditutup. v1 meninggalkan pisau di dalam bahan.

## Proses mesin
- `MachineSession.send` baru selesai saat pisau diperkirakan selesai, bukan saat data habis terkirim. Tanpa "Kirim bertahap", perkiraannya tidak ada, jadi selesai saat data habis.
- Persentase dan sisa waktu dihitung dari panjang jalur dan kecepatan, karena mesin tidak melaporkan posisi. `cutUntil` di `core` mengubahnya menjadi garis yang sudah terpotong dan letak pisau, untuk tampilan bahan dan 3D.
- Selama mesin bekerja, desain dan setelan dikunci (`inert`), supaya yang terlihat sama dengan yang sedang dipotong.
- Jeda pengiriman memakai pewaktu di Web Worker (`steadySleep`). Browser memperlambat pewaktu halaman yang tersembunyi sampai sekali per menit, dan pisau akan menunggu di dalam bahan.
- Sanitasi SVG untuk garis potong juga membuang `url()` di semua atribut dan elemen di luar namespace SVG. Build memakai CSP sebagai lapis kedua.

## Satuan di layar
Panjang ditampilkan dan diisi dalam cm atau mm sesuai dropdown Satuan (bawaan cm), kecuali offset pisau dan overcut yang tetap mm. Pengaturan, `core`, dan `transport` tetap mm. Konversinya hanya di `LengthField` dan `formatLength`.

## Bahasa (Fase 6)
- Teks Indonesia ditulis langsung di kode, di dalam `t('...')` (`i18n.ts`). `en.ts` berisi bahasa Inggrisnya, dengan teks Indonesia sebagai kunci. Teks tanpa terjemahan, atau nilai `{nama}` yang lupa diisi, gagal di `pnpm typecheck`.
- Yang disimpan di proyek (catatan objek) dan pesan dari paket lain tetap Indonesia, dan baru diterjemahkan saat ditampilkan (`tKnown`).
- `i18n.test.ts` mencari teks Indonesia yang tidak ada di kamus. `english.spec.ts` menjalankan app dalam bahasa Inggris dan mencari kata Indonesia yang tersisa di layar.
- Kolom isian angka digambar browser, jadi tanda desimalnya mengikuti bahasa browser, bukan bahasa app. Nama app terpasang di `manifest.webmanifest` tetap berbahasa Indonesia.

## Import SVG
`apps/web/src/importSvg.ts` memakai mesin SVG browser untuk transform dan CSS, jadi tidak bisa masuk `core`. Hasilnya `Path[]` dalam mm. Titiknya harus sama persis dengan v1, karena `simplify()` peka terhadap selisih pembulatan.

## Teks (Fase 1)
- `packages/text`: huruf menjadi `Path[]` dengan HarfBuzz (harfbuzzjs, MIT). Dipilih daripada opentype.js karena menangani sambungan huruf script seperti Chrome. Baru dimuat saat teks dipakai. CSP perlu `wasm-unsafe-eval`.
- `weld()` di `core` memakai clipper2-ts (BSL-1.0), yang juga bisa membuat garis tepi untuk Fase 2.
- Font bawaan berlisensi OFL, ada di `apps/web/src/fonts` bersama lisensinya. Font lain yang dipakai ikut disimpan di proyek.

## Proyek dan undo (Fase 1)
- `sw.js` menyimpan semua berkas hasil build di browser, jadi app terpasang jalan tanpa server. Daftarnya ditulis plugin `offline` di `vite.config.ts`. Versi baru menunggu sampai semua jendela ditutup, supaya app tidak berganti saat memotong. Port 4721 harus tetap: desain, setelan, dan izin USB menempel pada alamatnya.
- `history.ts`: undo/redo atas seluruh isi desain. Perubahan beruntun pada hal yang sama menjadi satu langkah. Garis huruf yang selesai belakangan dimasukkan ke semua langkah (`amend`), supaya undo tidak memunculkan teks dengan garis milik teks lain.
- File `.jinka` adalah JSON: objek, cermin, jumlah, ukuran bahan, dan font. Setelan mesin tidak ikut. `parseProject` memeriksa semua isinya, karena file bisa datang dari mana saja.
- Desain terakhir disimpan otomatis di IndexedDB (`autosave.ts`) dan diperiksa dengan cara yang sama saat dimuat.

## Tampilan (Fase 1)
- Kiri: tambah dan daftar objek. Tengah: bahan atau mesin 3D, dan panel gerak pisau saat terhubung. Kanan: setelan dalam tab Objek, Bahan, dan Mesin. Peringatan dan tombol potong ada di bawah tab, jadi selalu terlihat.
- `radix-ui` untuk tab, tooltip, dan popover; `lucide-react` untuk ikon. CSS tetap ditulis sendiri di `styles.css` dengan warna sebagai custom property, yang juga dibaca oleh canvas.
- Magenta (`--blade`) hanya untuk garis potong dan tombol yang membuat pisau memotong.
- `Preview` (bahan, untuk menyusun) dan `MachineView` (mesin 3D) memakai `useObjectCanvas` untuk memilih dan menggeser objek.
- Ukur lewat sudut dan snap dihitung di `core/arrange.ts` (`cornerScale`, `snap`). Gagang ukur dan putar hanya ada di `Preview`.
- Objek bisa diputar ke sudut bebas (`rotateItems`). Posisinya tetap pojok kotak yang melingkupinya (`footprint`), jadi rata, snap, susun hemat, dan batas area potong tidak perlu tahu soal kemiringan. Bingkai yang ikut miring ada di `frameAround`. Kelipatan 90 derajat dihitung tanpa sinus, supaya HPGL-nya tetap sama persis dengan v1.
- Tampilan mesin memakai Three.js (`machineScene.ts`), dimuat baru saat pertama dibuka. Bentuknya meniru foto mesin Noval; yang terukur hanya penggaris, jarak dan celah roller, dan lebar klip.
- Desain dan label digambar di canvas 2D di atasnya. `camera.ts` mengubah titik mesin ke layar dan sebaliknya, dan `aim` membuat kamera Three.js melihat titik yang sama persis. Tanpa WebGL, letak desain tetap bisa diatur.
- Gulir memperbesar di titik penunjuk, menarik latar menggeser (`viewport.ts` untuk `Preview`). Selama tidak diperbesar, `Preview` selalu menampilkan semuanya.
- Pintasan keyboard ada di `App.tsx`. Tombol panah hanya menggeser objek, tidak pernah pisau, dan diabaikan saat fokus ada di panel mesin.
- Letak klip dihitung `suggestClamps` di `core`, dalam mm pada penggaris mesin.

## Objek (Fase 1)
- Desain adalah daftar objek, teks atau SVG. Tiap objek punya ukuran, putaran, dan posisi (`LayoutItem` di `core/layout.ts`). Satu objek di posisi 0,0 menghasilkan HPGL yang sama dengan v1.
- Posisi dihitung dari pojok kanan depan bahan, sesudah margin, searah gerak mesin.
- Cermin dan jumlah berlaku untuk seluruh desain. Menyalakan cermin juga menukar posisi dan arah putar tiap objek (`mirrorItems`).
- Objek bisa juga berupa bentuk (`core/shape.ts`). Bentuk digambar ulang saat ukurannya berubah, bukan diskalakan, jadi sudut bulatnya tetap. Pengecualian: saat beberapa objek diperbesar bersama, sudutnya ikut membesar.
- Garis tepi teks (`outlineAround`) disimpan dalam ukuran asli huruf, jadi ikut membesar bersama teksnya. Garis tepi gambar tidak: jaraknya tetap.
- Grup hanya nomor di objek (`group`), tanpa tingkat. Yang bergerak bersama disebut unit (`unitsOf`). Memutar, meratakan, dan susun hemat memperlakukan satu unit sebagai satu gambar. Salinan dan proyek yang dibuka mendapat nomor baru, supaya tidak menyatu dengan grup lain.
- Garis antarobjek belum digabung. Kalau bersilangan, keduanya tetap dipotong.

## Gambar (Fase 2)
- `core/trace.ts`: `imageField` (transparansi, gelap, atau beda dari warna latar), `smoothField`, `traceField` (marching squares), lalu `finishTrace` (skala ke mm, buang bintik, isi lubang, garis tepi dengan Clipper2). Semuanya fungsi murni.
- `apps/web/src/pictures.ts` membaca berkas gambar di browser dan mengecilkannya sampai sisi terpanjang 2400 piksel. Gambar kecil diperbesar sampai 1200 piksel, paling banyak 4 kali. `ImageSpec.scale` selalu dihitung terhadap 1200 piksel, supaya proyek lama tetap berukuran sama.
- Ketelitian terukur dengan kotak miring 60 mm dan lubang 20 mm di gambar 100 mm: tepi dan lubang meleset kurang dari 0,02 mm, sudut tajam membulat 0,04 mm (2400 piksel) atau 0,07 mm (1200 piksel).
- `toSvg` di `core` menyimpan garis hasil trace sebagai SVG dalam mm.
- Berkas aslinya disimpan di objek dan di proyek `.jinka`, jadi setelan trace selalu bisa diubah lagi.
- Jarak garis tepi dalam mm asli. Mengubah ukuran objek mengubah skala gambar, bukan jarak garis tepinya.
- Garis tepi dibuat dari paling banyak 8000 titik, karena Clipper2 menjadi sangat lambat di atas itu. Untuk foto berbintik, bentuknya disederhanakan dulu.
- Trace berjalan di thread utama. Pindahkan ke Web Worker kalau terasa menghambat.

## Produksi (Fase 3)
- `core/pack.ts` menyusun kotak objek (tempat kosong terdepan, beberapa urutan, boleh putar 90 derajat) supaya semua salinan memakai bahan sependek mungkin, atau supaya lembaran terisi penuh. Objek yang bertumpuk dianggap satu gambar. Hasilnya posisi objek biasa, jadi bisa diurungkan dan digeser lagi.
- Salinan tetap berupa kisi dari seluruh desain. Menyelipkan bentuk ke lekukan bentuk lain belum didukung.
- Kalau ada objek yang disembunyikan (sudah dipotong), kisi tidak bisa menghindarinya. Setiap salinan lalu menjadi objek sendiri dan diletakkan di celah yang kosong, dengan jarak antar-stiker (`used` di `PackOptions`). Yang dihindari adalah kotak objeknya, bukan bentuk persisnya.
- Kotak weeding ditambahkan di `buildJob` dan dipotong terakhir. Jaraknya sama dengan jarak antar-stiker, tetapi mendekat kalau tidak ada ruang di bahan. App memperingatkan, tidak memblokir, kalau garisnya melewati objek yang disembunyikan (`runsOver`).
- "Lanjut di sisa bahan" hanya memindahkan awal potong di app (`advanceOrigin`) dan memendekkan panjang lembaran. Tidak ada yang dikirim ke mesin.
- Setelan pisau dan catatan angka panel diingat per jenis bahan (`changeKind`). App tidak menyarankan angka, karena harus berasal dari tes potong.

## Cetak lalu potong (Fase 4)
- Objek selain gambar dicetak kalau punya warna (`fill`, dan `backing` untuk alas teks). `colors.ts` menempatkan warnanya dengan `placePaths`, fungsi yang juga menempatkan garis potong, jadi keduanya tidak bisa berbeda.
- `printOnly`: objek dicetak tetapi tidak pernah masuk ke data potong. Penyaringannya di `layout()` di `core`. Tempatnya tetap dihitung untuk jarak antarsalinan.
- Lebihan warna (bleed) digambar lebih dulu, di bawah semua warna, jadi tidak pernah menutupi objek lain. Urutan daftar objek adalah urutan cetak: yang terakhir paling depan.
- SVG dengan warna asli (`svgPicture.ts`) dicetak sebagai gambar vektor dari berkasnya sendiri, bukan dari garis potong. Untuk layar dipakai versi piksel 2000. `region` adalah bagian yang terlihat, dalam mm yang sama dengan garisnya, jadi keduanya digambar dengan satu transform.
- SVG berwarna selalu ditampilkan lewat elemen `image`, tempat browser tidak menjalankan skrip dan tidak memuat apa pun dari luar. Isinya tetap disanitasi setiap kali dimuat, termasuk dari berkas proyek. Yang boleh tersisa hanya `url(#...)` dan gambar PNG, JPG, WebP, atau GIF yang tertanam.
- "Tepi luar saja" memakai `silhouette` di `core`. Jaraknya dihitung dari garis SVG, tanpa tebal stroke.
- Lebihan warna SVG dibuat dari 12 salinan yang digeser ke sekeliling. Kalau hanya tepi luar yang dipotong, bagian dalamnya diputihkan lagi supaya lubang tetap warna kertas.
- Tampilan 3D tidak menggambar gambar dan SVG berwarna, hanya garis potongnya.
- Cetak saja memakai lembar yang sama tanpa tanda, jadi tidak bisa dipotong mengikuti cetakan. Dengan `printMarks`, tanda yang sama ikut dicetak, jadi lembarnya masih bisa dipotong nanti.
- `PrintSheet` mencetak objek gambar dan 3 tanda silang lewat dialog cetak browser, dengan ukuran halaman dari ukuran bahan. Gambarnya memakai piksel yang sama dengan yang di-trace, jadi cetakan dan garis potong berasal dari sumber yang sama.
- `marksFor` menaruh tanda 8 mm dari tepi, di bagian lembar yang masih terjepit. Mode ini menaikkan margin menjadi minimal 12 mm supaya desain tidak menutupi tanda.
- Pemakai menggeser pisau ke tiap tanda dan mencatatnya. `register` menghitung matriks affine dari lembar ke mesin, dan menolak urutan terbalik, skala meleset lebih dari 10%, miring lebih dari 10 derajat, atau sudut antar-tanda yang meleset lebih dari 1 derajat.
- `buildJob` menata desain pada lembar (`sheet`), lalu mengubah garisnya dengan matriks itu sebelum kompensasi pisau. Awal potong hanya menentukan tempat kepala menunggu.
- Catatan tanda dihapus saat koneksi putus, Origin ditekan, atau ukuran bahan berubah. Memotong diblokir sampai ketiga tanda dicatat.
- "Gambar dengan pulpen" menggantikan printer: `penDrawing` di `core` membuat tanda, garis desain (`artOf`), dan garis potong sebagai garis putus-putus, tanpa kompensasi pisau. Lembarnya dianggap tepat di awal potong, dan encoder menolak apa pun di luar lembar. Catatan tanda dihapus, karena lembarnya akan dipasang ulang.
- Lembar yang tidak dipindah sejak digambar atau dipotong (`lastMatrix`) hanya butuh satu tanda. `sameSheet` menggeser letak lama sejauh selisih ujung pulpen dan pisau, dan menolak lebih dari 5 mm. Kalau tiga tanda dicatat dan letaknya bergeser lebih dari itu, app memberi tahu, karena tiga tanda yang salah dengan jarak sama tetap terlihat cocok.
- Memakai lembar lagi: objek dengan `hidden` tidak dicetak, tidak dipotong, dan tidak ikut menentukan tempat salinan. Di layar ia menjadi bayangan yang tidak bisa digeser. Salinannya diubah menjadi objek sendiri lebih dulu, karena tempat salinan bergantung pada ukuran desain. `hasMarks` berarti tandanya sudah ada di lembar: printer dan pulpen tidak menggambarnya lagi, dan pulpen harus mencatat ketiga tanda dulu supaya gambar baru mengikuti tanda lama.
- Peringatan "berubah sejak dicetak" hanya muncul kalau ada objek terlihat yang tidak ada di cetakan terakhir, atau kalau ukuran dan tata letak lembarnya berubah.
- Hanya untuk `feedAxis` X, karena pada sumbu Y encoder membalik arah desain.

## Kalibrasi ukuran
"Tes kotak 15 cm" (`testBox`) dipotong lalu diukur. `calibrate` menghitung unit per mm yang baru untuk tiap sumbu. Ukuran yang meleset lebih dari 1 cm ditolak, karena kemungkinan besar salah baca.

## Library yang layak dinilai
- Font ke kurva: opentype.js. Font sistem: Local Font Access API di Chrome desktop, dengan fallback unggah font
- Gabung huruf (weld) dan garis tepi: clipper-lib atau port Clipper2
- Trace: ditulis sendiri di `core/trace.ts`. Paket Potrace di npm berlisensi GPL-2.0
Periksa lisensi dan status pemeliharaannya saat memilih.

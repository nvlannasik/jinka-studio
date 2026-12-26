# Mesin: Jinka Pro Series 721

Pelat belakang: "Cutting Plotter", Type 721, 85-264 V, 1 A. Panel: Reset, Offline/Pause, Setup, Test, Origin, MOVE, F+/F-, V+/V-.

## Terbukti di mesin ini (24 Des 2026)
- macOS (Apple Silicon) melihatnya sebagai `STM32 USB DEVICE`, VID `0x0483` (1155), PID `0x5750` (22352). Tidak ada `/dev/cu.*`: ini BUKAN port serial. Driver CH340 tidak relevan.
- Terhubung dan menerima perintah dari browser di Mac lewat v1 (jalur bawaannya WebUSB, bahasa bawaannya HPGL).
- Tes huruf F berhasil menurut Noval.
- Jinka Studio (versi baru, Fase 0) memotong desain SVG lewat WebUSB, dan hasilnya sesuai menurut Noval. Angka ukurannya belum dicatat.
- Geser pisau dari web berhasil dan arahnya sesuai tampak depan mesin:
  - Panah kiri menambah HPGL **Y** (kepala bergerak melintang, nol di kanan).
  - Panah atas menambah HPGL **X** (arah gulungan bahan).
- **39,474 unit/mm.** Tes kotak 15 cm dengan 40 unit/mm (bawaan v1) terukur 15,2 cm, jadi 1,3% terlalu besar. Setelah kalibrasi, kotak kedua terukur pas 15 cm menurut Noval. Mesin 721 lain dilaporkan 39,45 (1002 dpi). Bawaan app sekarang 39,474; golden file tetap memakai 40.
- Kotak itu dipotong dengan setelan app: offset pisau 0,25 mm, overcut 1 mm, kecepatan 100 mm/s, tekanan 80 gram.
- Kertas A4 polos tanpa alas nyangkut saat dipotong dengan pisau. Itu wajar: pakai stiker beralas, cutting mat, atau pulpen untuk tes.

### Potong mengikuti tanda (25 Des 2026)
- Lembar digambar mesin dengan pulpen ("Gambar dengan pulpen"), dilepas, dipasang lagi, ketiga tandanya dicatat, lalu dipotong dengan pisau. Menurut Noval, hasilnya sesuai dengan perhitungan (target di bawah 1 mm). Angka selisih dan kemiringan lembarnya tidak dicatat.
- Pulpen bisa dipasang di tempat pisau dan menggambar dari app.
- Lembar yang tidak dipindah: digambar pulpen, pulpen diganti pisau, lalu dipotong setelah letaknya dicatat ulang ("Lembar tidak dipindah"). Menurut Noval hasilnya presisi (dicatat 26 Des 2026). Angka selisihnya tidak dicatat.

### Batal dari app (26 Des 2026)
- Pisau terangkat setelah batal dari app, menurut Noval.
- Setelah Batalkan ditekan, mesin berhenti dalam sekitar 3 sampai 5 detik menurut Noval. App membatasi data yang dikirim lebih dulu ke sekitar 3 detik gerakan. Satu garis yang sangat panjang bisa membuatnya lebih lama; itu belum dites.

### Di Raspberry Pi (26 Des 2026)
- Raspberry Pi 4B dengan Ubuntu 24 mengenali mesin tanpa driver tambahan. Kernel memasang `usblp` sebagai `usblp0` (USB full speed, pembuat `XILI`).
- Antarmuka USB-nya kelas printer (7), nomor 0, alternate 0, protokol 2 (dua arah).
- Baru dikenali saja. Mengirim data dari Pi belum dites.

### Bidang kerja (dibaca Noval di penggaris mesin, 24 Des 2026)
- Penggaris depan 0 sampai 72 cm, angka 0 di kanan.
- Pisau di titik nol (paling kanan) ada di angka 9,5 cm, dan mentok kiri di 69 cm. Jarak jangkau kepala: **59,5 cm**, bukan 63 cm seperti bawaan v1.
- Angka penggaris = 9,5 cm + posisi melintang dari titik nol paling kanan. Kalau Origin digeser ke kiri, lebar yang tersisa = 69 cm - angka penggaris di posisi Origin.
- Ada roller penarik bahan dan 3 roda penjepit.
- Roller penarik terbagi dua. Celahnya ada di angka 36 sampai 37 cm (dibaca Noval, 27 Des 2026), jadi tengahnya 27 cm dari titik nol. Roda penjepit di atas celah itu tidak menekan bahan ke roller, jadi letakkan di luar celah.
- Celah roller lebarnya 1 cm, dan satu klip (roda penjepit) lebarnya 3 cm. Di kiri dan kanan celah, ujung roller masing-masing 1 cm halus tanpa tekstur (foto dan ukuran Noval, 27 Des 2026). Jadi 3 cm di sana dihindari, dan tengah klip minimal 3 cm dari tengah celah. Apakah bagian halus itu benar kurang mencengkeram belum dites; ini pilihan yang aman.
- Roller ada di belakang pisau (sisi jauh dari pemakai), jaraknya 1 sampai 1,1 cm dari alur pisau ke titik roda karet menyentuh roller (diukur Noval, 27 Des 2026; sebelumnya diperkirakan 2 cm). Akibatnya, ujung lembaran sudah lepas dari roller saat dipotong. App menandai 1,5 cm terakhir, sedikit lebih panjang untuk lembar yang terpasang miring, dan memberi peringatan, tidak memblokir.
- Letak tanda + ketiga tetap dihitung 2 cm dari ujung lembaran (`MARKS_END_MM`), supaya cocok dengan lembar yang sudah dicetak atau digambar.

## Belum terbukti (tanyakan atau tes)
- Apakah angka kecepatan 100 mm/s dan tekanan 80 gram dari app benar dipakai mesin, atau mesin tetap mengikuti panelnya. Hasil potong yang baik saja tidak membuktikannya. Angka di panel fisik belum dicatat.
- Setelan v1 yang akhirnya dipakai saat berhasil (HPGL atau DMPL, sinyal aktivasi CDC menyala atau tidak). Diasumsikan bawaan.
- Nomor endpoint USB. App menampilkannya saat terhubung. Kelas antarmukanya sudah terbukti.
- Mengirim ke mesin dari Raspberry Pi lewat `/dev/usb/lp0`, dan apakah sambungan USB-nya stabil selama satu potongan penuh.
- `VS` (kecepatan) dan `FS` (tekanan). Pada VEVOR SK-720L, `VS` bekerja dan tekanan hanya dari panel. Satuan `VS` berbeda antarmesin.
- Kecepatan dan tekanan di panel. Foto tanggal 24 Des 2026 menunjukkan kira-kira 57 atau 67 mm/s dan 85 g, tetapi digitnya kabur. Samakan "Kecepatan di panel" di app dengan angka aslinya.
- Cetak lalu potong dengan printer asli: skala dan ketelitian printernya, dan selisih akhir garis potong terhadap cetakan. Targetnya di bawah 1 mm. Mencatat tanda dan memotongnya sudah terbukti dengan pulpen.
- Apakah tombol Origin menggeser batas gerak mesin sendiri. Anggap tidak: batas ujung 69 cm harus dijaga app.
- Apakah bahan benar bergeser di 1,5 cm terakhir lembaran.
- Ujung kiri dan kanan roller. Dari foto, tekstur di kanan masih ada sampai sekitar 10,5 cm. Saran klip di app menganggap roller ada di seluruh jangkauan pisau.
- Apakah `IN;` mengubah titik nol. v1 menghindarinya dengan mengirim `IN;` hanya sekali per koneksi.
- Kapasitas buffer. v1 menahan sekitar 1024 byte data yang belum dieksekusi.
- Sensor contour. Tidak ada titik laser atau lampu di dekat pisau saat mesin menyala (menurut Noval, 27 Des 2026), dan tidak terlihat di foto. Anggap tidak ada: tanda + dicatat dengan mata.

## Protokol
- HPGL absolut: `IN;` `PUx,y;` `PDx,y;` `PU;`. Satu titik per perintah.
- Jangan pakai `PR` (relatif). SK-720L mengabaikannya dan kepala menabrak ujung.
- Transport: bulk OUT, lebih disukai kelas antarmuka 7 (printer), lalu 10, lalu 255. Potongan sekitar 64 byte. USB NAK adalah flow control alaminya.
- Mesin tidak melaporkan posisi atau progres. Posisi di app hanya hitungan.
- Membatalkan pengiriman tidak menghentikan data yang sudah di buffer. App menambahkan `PU;` di belakangnya supaya pisau terangkat. Darurat: tombol Offline/Pause atau sakelar daya.
- Setelah batal di tengah jalan: tutup koneksi, minta Reset mesin, anggap posisi tidak diketahui.
- Di Linux, driver `usblp` biasanya menyediakan mesin ini sebagai `/dev/usb/lp0`. Nomornya bisa berubah setelah kabel dicolok ulang.

## Kompensasi pisau (drag knife)
- Offset bawaan 0,25 mm, overcut 1 mm. Untuk pulpen keduanya 0.
- Poros digeser maju sejauh offset, lalu diberi busur di sudut di atas 20 derajat. Lihat `toolpath()` di v1.
- Kurva disederhanakan dengan toleransi 0,02 mm supaya data tidak lebih lambat dari pisau.
- Bentuk kecil dipotong sebelum bentuk yang mengelilinginya.

## Rujukan mesin sejenis
- https://github.com/CodeBrauer/cutting-plotter-macos (SK-720L, kelas printer, HPGL)
- https://github.com/mcmartnor/vevor-cutter-macos (VID/PID sama tetapi chip CH554, perilaku bisa berbeda)
- https://blog.abysm.org/2021/03/vinyl-cutter-driver/ (0483:5750 = printer, 0483:5740 = COM virtual)
- https://wiki.london.hackspace.org.uk/view/Equipment/OldVinylCutter (Jinka JK721)

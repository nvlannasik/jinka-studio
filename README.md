# Jinka Studio

Paket awal untuk melanjutkan web app Jinka 721 di Claude Code.

## Mulai
```bash
curl -fsSL https://claude.ai/install.sh | bash   # sekali saja, lalu buka terminal baru
cd jinka-studio
git init && git add . && git commit -m "Paket awal dari v1"
claude
```

Tekan Shift+Tab sampai masuk plan mode, lalu tempel prompt ini:

> Baca CLAUDE.md, semua file di docs/, dan reference/potong-jinka-v1.html. Tanyakan dulu hal di HARDWARE.md yang belum terbukti dan minta persetujuanku soal stack di ARCHITECTURE.md. Setelah itu buat rencana Fase 0. Tampilan akhirnya harus sekelas web app desain modern: cepat, rapi, dan enak dipakai. Jangan mengirim apa pun ke mesin tanpa izinku.

## Isi
- `CLAUDE.md`: konteks dan aturan yang dibaca Claude Code
- `docs/`: fakta mesin, arsitektur, roadmap
- `reference/`: v1 yang sudah jalan, contoh output HPGL, dan mesin tiruan untuk tes
- `samples/`: SVG contoh

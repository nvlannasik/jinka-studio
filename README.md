# Jinka Studio

Web app untuk mesin cutting sticker Jinka Pro 721: buka SVG, atur susunan, lalu potong langsung dari browser.

## Mulai
```bash
npm install -g pnpm   # sekali saja
pnpm install
pnpm dev              # buka http://localhost:5173 di Chrome atau Edge
```

Tanpa mesin: pilih Pengaturan mesin, Koneksi, Simulasi.

## Isi
- `CLAUDE.md`: konteks dan aturan yang dibaca Claude Code
- `packages/core`: geometri, toolpath, dan encoder HPGL (fungsi murni)
- `packages/transport`: WebUSB, Web Serial, simulator, dan pengiriman bertahap
- `apps/web`: tampilan (React + Vite)
- `docs/`: fakta mesin, arsitektur, roadmap
- `reference/`: v1 yang sudah jalan, contoh output HPGL, dan mesin tiruan untuk tes
- `samples/`: SVG contoh

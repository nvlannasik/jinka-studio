import { MARK_MARGIN_MM } from '@jinka/core';
import { CheckField } from './fields';
import { Info } from './Info';
import { type Change, canPrintCut, isPrintCut, type Settings } from './settings';

interface PrintCutProps {
  settings: Settings;
  onSettings: Change<Settings>;
  /** Why the sheet cannot be printed now. */
  problem: string | undefined;
  onPrint: () => void;
}

export function PrintCut({ settings: s, onSettings, problem, onPrint }: PrintCutProps) {
  return (
    <section>
      <div className="heading">
        <h2>Cetak lalu potong</h2>
        <Info topic="Cetak lalu potong">
          <p>
            Cetak gambarnya bersama 3 tanda silang, pasang lembarnya di mesin, lalu tunjukkan letak ketiga
            tanda dengan pisau. App menghitung posisi dan kemiringan lembar, jadi tidak harus terpasang lurus
            sempurna.
          </p>
          <p>
            Di dialog cetak, pilih skala 100% (bukan “Sesuaikan halaman”), ukuran kertas yang sama, dan warna
            latar tidak diperlukan.
          </p>
          <p>Hanya objek gambar yang dicetak. Teks dan SVG hanya dipotong.</p>
          <p>Beri garis tepi 2 mm pada gambar, supaya selisih kecil tidak terlihat.</p>
        </Info>
      </div>
      <fieldset disabled={!canPrintCut(s)}>
        <CheckField
          checked={isPrintCut(s)}
          onChange={(printCut) =>
            onSettings({ printCut, ...(printCut && { margin: Math.max(s.margin, MARK_MARGIN_MM) }) })
          }
        >
          Cetak gambar dulu, lalu potong mengikuti cetakan
        </CheckField>
      </fieldset>
      {!canPrintCut(s) && (
        <p className="hint">
          {s.isSheet ? 'Butuh arah gulungan sumbu X.' : 'Pilih ukuran lembaran dulu, misalnya A4 tegak.'}
        </p>
      )}
      {isPrintCut(s) && (
        <>
          <button type="button" disabled={problem !== undefined} onClick={onPrint}>
            Cetak lembar
          </button>
          <p className="hint">{problem ?? 'Cetak dengan skala 100%, di kertas stiker yang akan dipotong.'}</p>
        </>
      )}
    </section>
  );
}

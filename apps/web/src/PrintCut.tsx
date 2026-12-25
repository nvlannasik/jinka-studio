import { MARK_MARGIN_MM } from '@jinka/core';
import { Printer } from 'lucide-react';
import { CheckField, LengthField } from './fields';
import { Info } from './Info';
import { type Change, canPrintCut, isPrintCut, type Settings } from './settings';

interface PrintCutProps {
  settings: Settings;
  onSettings: Change<Settings>;
  /** Why the sheet cannot be printed now. */
  problem: string | undefined;
  /** Whether anything has a color of its own, so that bleed matters. */
  hasColor: boolean;
  onPrint: () => void;
}

export function PrintCut({ settings: s, onSettings, problem, hasColor, onPrint }: PrintCutProps) {
  return (
    <section>
      <div className="heading">
        <h2>Cetak</h2>
        <Info topic="Cetak">
          <p>
            Yang dicetak adalah gambar, dan objek yang diberi warna di tab Objek. SVG dicetak dengan warna
            aslinya, atau dengan satu warna.
          </p>
          <p>
            Lebihan warna mencetak warna sedikit melewati garis potong, supaya tidak ada tepi putih kalau
            potongannya bergeser sedikit.
          </p>
          <p>
            Untuk cetak lalu potong, desain dicetak bersama 3 tanda silang, pasang lembarnya di mesin, lalu
            tunjukkan letak ketiga tanda dengan pisau. App menghitung posisi dan kemiringan lembar, jadi tidak
            harus terpasang lurus sempurna.
          </p>
          <p>
            Di dialog cetak, pilih skala 100% (bukan “Sesuaikan halaman”), ukuran kertas yang sama, dan warna
            latar tidak diperlukan.
          </p>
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
          Cetak dulu, lalu potong mengikuti cetakan
        </CheckField>
      </fieldset>
      {!canPrintCut(s) && (
        <p className="hint">
          {s.isSheet ? 'Butuh arah gulungan sumbu X.' : 'Pilih ukuran lembaran dulu, misalnya A4 tegak.'}
        </p>
      )}
      {hasColor && (
        <div className="grid">
          <LengthField
            unit={s.displayUnit}
            label="Lebihan warna"
            value={s.bleed}
            min={0}
            max={3}
            onChange={(bleed) => onSettings({ bleed })}
          />
        </div>
      )}
      {s.isSheet && (
        <>
          <button type="button" disabled={problem !== undefined} onClick={onPrint}>
            <Printer size={17} aria-hidden="true" />
            {isPrintCut(s) ? 'Cetak lembar' : 'Cetak saja'}
          </button>
          <p className="hint">
            {problem ??
              (isPrintCut(s)
                ? 'Cetak dengan skala 100%, di kertas stiker yang akan dipotong.'
                : 'Tanpa tanda, jadi tidak bisa dipotong mengikuti cetakan. Pilih skala 100%.')}
          </p>
        </>
      )}
    </section>
  );
}

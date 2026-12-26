import { MARK_MARGIN_MM } from '@jinka/core';
import { PenLine, Printer } from 'lucide-react';
import { CheckField, LengthField } from './fields';
import { Info } from './Info';
import { t } from './i18n';
import { type Change, canPrintCut, isPrintCut, type Settings } from './settings';

interface PrintCutProps {
  settings: Settings;
  onSettings: Change<Settings>;
  /** Why the sheet cannot be printed now. */
  problem: string | undefined;
  /** Whether anything has a color of its own, so that bleed matters. */
  hasColor: boolean;
  onPrint: () => void;
  /** Why a pen in the machine cannot draw the sheet now. */
  penProblem: string | undefined;
  onDraw: () => void;
}

export function PrintCut({
  settings: s,
  onSettings,
  problem,
  hasColor,
  onPrint,
  penProblem,
  onDraw,
}: PrintCutProps) {
  return (
    <section>
      <div className="heading">
        <h2>{t('Cetak')}</h2>
        <Info topic={t('Cetak')}>
          <p>
            {t(
              'Yang dicetak adalah gambar, dan objek yang diberi warna di tab Objek. SVG dicetak dengan warna aslinya, atau dengan satu warna.',
            )}
          </p>
          <p>
            {t(
              'Lebihan warna mencetak warna sedikit melewati garis potong, supaya tidak ada tepi putih kalau potongannya bergeser sedikit.',
            )}
          </p>
          <p>
            {t(
              'Untuk cetak lalu potong, desain dicetak bersama 3 tanda silang, pasang lembarnya di mesin, lalu tunjukkan letak ketiga tanda dengan pisau. App menghitung posisi dan kemiringan lembar, jadi tidak harus terpasang lurus sempurna.',
            )}
          </p>
          <p>
            {t(
              'Di dialog cetak, pilih skala 100% (bukan “Sesuaikan halaman”), ukuran kertas yang sama, dan warna latar tidak diperlukan.',
            )}
          </p>
          <p>
            {t(
              'Tanpa printer, pulpen di tempat pisau bisa menggambar lembarnya: tanda silang, garis desain, dan garis putus-putus di tempat yang akan dipotong. Setelah itu lepas lembarnya, ganti pulpen dengan pisau, pasang lagi, lalu catat ketiga tanda. Kalau lembarnya tidak dilepas, satu tanda cukup.',
            )}
          </p>
          <p>
            {t(
              'Lembar yang sudah pernah dipotong bisa dipakai lagi: sembunyikan objek lama dengan ikon mata, nyalakan “Lembar ini sudah punya tanda”, lalu tambahkan objek baru di tempat kosong. Hati-hati dengan printer: stiker yang sudah terpotong bisa lepas dan tersangkut di dalamnya.',
            )}
          </p>
          <p>{t('Beri garis tepi 2 mm pada gambar, supaya selisih kecil tidak terlihat.')}</p>
        </Info>
      </div>
      <fieldset disabled={!canPrintCut(s)}>
        <CheckField
          checked={isPrintCut(s)}
          onChange={(printCut) =>
            onSettings({ printCut, ...(printCut && { margin: Math.max(s.margin, MARK_MARGIN_MM) }) })
          }
        >
          {t('Cetak dulu, lalu potong mengikuti cetakan')}
        </CheckField>
      </fieldset>
      {!canPrintCut(s) && (
        <p className="hint">
          {s.isSheet
            ? t('Butuh arah gulungan sumbu X.')
            : t('Pilih ukuran lembaran dulu, misalnya A4 tegak.')}
        </p>
      )}
      {s.isSheet && !isPrintCut(s) && (
        <CheckField
          checked={s.printMarks}
          onChange={(printMarks) =>
            onSettings({ printMarks, ...(printMarks && { margin: Math.max(s.margin, MARK_MARGIN_MM) }) })
          }
        >
          {t('Cetak tanda + di pinggir bahan')}
        </CheckField>
      )}
      {isPrintCut(s) && (
        <CheckField checked={s.hasMarks} onChange={(hasMarks) => onSettings({ hasMarks })}>
          {t('Lembar ini sudah punya tanda')}
        </CheckField>
      )}
      {hasColor && (
        <div className="grid">
          <LengthField
            unit={s.displayUnit}
            label={t('Lebihan warna')}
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
            {isPrintCut(s) ? t('Cetak lembar') : t('Cetak saja')}
          </button>
          <p className="hint">
            {problem ??
              (isPrintCut(s)
                ? s.hasMarks
                  ? t(
                      'Dicetak tanpa tanda, karena tanda lama yang dipakai. Ketepatannya bergantung pada cara printer menarik kertas.',
                    )
                  : t('Cetak dengan skala 100%, di kertas stiker yang akan dipotong.')
                : s.printMarks
                  ? t('Tanda + ikut dicetak, jadi lembar ini bisa dipotong nanti. Pilih skala 100%.')
                  : t('Tanpa tanda, jadi tidak bisa dipotong mengikuti cetakan. Pilih skala 100%.'))}
          </p>
        </>
      )}
      {isPrintCut(s) && (
        <>
          <button type="button" disabled={penProblem !== undefined} onClick={onDraw}>
            <PenLine size={17} aria-hidden="true" />
            {t('Gambar dengan pulpen')}
          </button>
          {/* The same problem is already explained below the other button. */}
          {(!penProblem || penProblem !== problem) && (
            <p className="hint">
              {penProblem ??
                (s.hasMarks
                  ? t('Digambar tanpa tanda baru, mengikuti tanda yang baru saja dicatat.')
                  : t(
                      'Ganti pisau dengan pulpen dulu. Pojok kanan depan lembar harus tepat di awal potong.',
                    ))}
            </p>
          )}
        </>
      )}
    </section>
  );
}

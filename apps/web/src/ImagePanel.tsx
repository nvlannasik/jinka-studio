import type { TraceMode } from '@jinka/core';
import { CheckField, LengthField, NumberField, SelectField } from './fields';
import { Info } from './Info';
import { type Text, t } from './i18n';
import { SENSITIVITY } from './pictures';
import type { LengthUnit } from './settings';
import type { Design, ImageSpec } from './useDesign';

interface ImagePanelProps {
  id: number;
  spec: ImageSpec;
  design: Design;
  unit: LengthUnit;
  onSaveSvg: () => void;
}

const MODES: [TraceMode, Text][] = [
  ['alpha', 'Bagian yang tidak transparan'],
  ['background', 'Selain warna latar'],
  ['dark', 'Bagian yang gelap'],
];

export function ImagePanel({ id, spec, design, unit, onSaveSvg }: ImagePanelProps) {
  const change = (to: Partial<Omit<ImageSpec, 'data' | 'scale'>>) => design.changeImage(id, to);
  return (
    <section>
      <div className="heading">
        <h2>{t('Gambar')}</h2>
        <Info topic={t('Gambar')}>
          <p>
            {t(
              'Garis tepi 0 memotong persis di pinggir bentuk. Untuk stiker, 2 mm memberi pinggiran di sekelilingnya.',
            )}
          </p>
          <p>
            {t(
              'Jarak garis tepi tetap sama saat ukuran objek diubah. Lebar dan tinggi sudah termasuk garis tepi.',
            )}
          </p>
          <p>
            {t('Kalau ada bagian yang tidak ikut, naikkan kepekaan. Kalau latar ikut terpotong, turunkan.')}
          </p>
          <p>
            {t(
              'Gambar langsung diubah menjadi garis vektor, sama seperti SVG, jadi tidak perlu dikonversi dulu. Unduh sebagai SVG kalau ingin menyuntingnya di aplikasi lain.',
            )}
          </p>
          <p>
            {t(
              'Warna latar diambil dari pojok gambar. Gambar diproses di komputer ini dan tidak dikirim ke mana pun.',
            )}
          </p>
        </Info>
      </div>
      <SelectField
        label={t('Yang dipotong')}
        value={spec.mode}
        options={MODES.map(([mode, name]) => [mode, t(name)] as const)}
        onChange={(mode) => change({ mode, sensitivity: SENSITIVITY[mode] })}
      />
      <div className="grid">
        <NumberField
          label={t('Kepekaan')}
          unit="%"
          value={Math.round(spec.sensitivity * 100)}
          min={1}
          max={99}
          onChange={(percent) => change({ sensitivity: percent / 100 })}
        />
        <LengthField
          unit={unit}
          label={t('Garis tepi')}
          value={spec.distance}
          min={0}
          max={50}
          onChange={(distance) => change({ distance })}
        />
        <LengthField
          unit={unit}
          label={t('Buang bintik di bawah')}
          value={spec.speck}
          min={0}
          max={50}
          onChange={(speck) => change({ speck })}
        />
      </div>
      <CheckField checked={spec.fillHoles} onChange={(fillHoles) => change({ fillHoles })}>
        {t('Isi lubang')}
      </CheckField>
      <button type="button" onClick={onSaveSvg}>
        {t('Unduh sebagai SVG')}
      </button>
    </section>
  );
}

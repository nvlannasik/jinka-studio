import { LengthField, SelectField } from './fields';
import { Info } from './Info';
import { t } from './i18n';
import type { LengthUnit } from './settings';
import type { Design, SvgSpec } from './useDesign';

interface SvgPanelProps {
  id: number;
  spec: SvgSpec;
  /** From the size of the file to its real size. */
  scale: number;
  unit: LengthUnit;
  design: Design;
}

const OUTLINE_MM = 2;

export function SvgPanel({ id, spec, scale, unit, design }: SvgPanelProps) {
  return (
    <section>
      <div className="heading">
        <h2>SVG</h2>
        <Info topic="SVG">
          <p>
            {t(
              '“Semua garis” memotong setiap garis di dalam SVG. Untuk logo berwarna yang dicetak, pilih “Tepi luar saja”, supaya bagian dalamnya tidak ikut terpotong.',
            )}
          </p>
          <p>
            {t(
              'Jaraknya dihitung dari tengah garis di SVG, jadi tambah jaraknya kalau garis luarnya tebal. Jarak itu ikut membesar saat ukuran diubah.',
            )}
          </p>
        </Info>
      </div>
      <SelectField
        label={t('Garis yang dipotong')}
        value={spec.cut}
        onChange={(cut) =>
          design.changeSvg(id, { cut, ...(cut === 'outline' && { distance: OUTLINE_MM / scale }) })
        }
        options={[
          ['all', t('Semua garis')],
          ['outline', t('Tepi luar saja')],
        ]}
      />
      {spec.cut === 'outline' && (
        <div className="grid">
          <LengthField
            unit={unit}
            label={t('Jarak garis tepi')}
            value={Math.round(spec.distance * scale * 100) / 100}
            min={0}
            max={50}
            onChange={(mm) => design.changeSvg(id, { distance: mm / scale })}
          />
        </div>
      )}
    </section>
  );
}

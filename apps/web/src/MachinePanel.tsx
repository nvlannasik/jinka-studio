import type { Point } from '@jinka/core';
import type { SessionState } from '@jinka/transport';
import { SelectField } from './fields';
import { Info } from './Info';
import { t } from './i18n';
import type { LengthUnit } from './settings';
import { formatLength } from './text';

interface MachinePanelProps {
  state: SessionState;
  details: string | undefined;
  unit: LengthUnit;
  step: number;
  onStep: (step: number) => void;
  frontView: boolean;
  onJog: (to: Point) => void;
  onSetOrigin: () => void;
  onResync: () => void;
  onTest: () => void;
  onTestBox: () => void;
}

const Arrow = ({ turn }: { turn: number }) => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" style={{ rotate: `${turn}deg` }}>
    <path
      d="M10 16V4M5 9l5-5 5 5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const STEPS = [0.1, 0.5, 1, 10, 50];

/** Everything that moves the machine without cutting the design. */
export function MachinePanel(props: MachinePanelProps) {
  const { state, details, unit, step, onStep, frontView, onJog, onSetOrigin, onResync, onTest, onTestBox } =
    props;
  const { head, origin, busy, moving } = state;
  const length = (mm: number) => formatLength(mm, unit);
  // From the front, left and up move away from zero.
  const k = frontView ? step : -step;
  const jog = (across: number, along: number) => onJog([head[0] + across * k, head[1] + along * k]);
  return (
    <section className="machine" aria-label={t('Posisi pisau')}>
      <div className="pad">
        <button
          type="button"
          className="up"
          aria-label={t('Geser ke atas')}
          disabled={busy}
          onClick={() => jog(0, 1)}
        >
          <Arrow turn={0} />
        </button>
        <button
          type="button"
          className="left"
          aria-label={t('Geser ke kiri')}
          disabled={busy}
          onClick={() => jog(1, 0)}
        >
          <Arrow turn={-90} />
        </button>
        <button type="button" className="home" disabled={busy} onClick={() => onJog([0, 0])}>
          {t('Ke nol')}
        </button>
        <button
          type="button"
          className="right"
          aria-label={t('Geser ke kanan')}
          disabled={busy}
          onClick={() => jog(-1, 0)}
        >
          <Arrow turn={90} />
        </button>
        <button
          type="button"
          className="down"
          aria-label={t('Geser ke bawah')}
          disabled={busy}
          onClick={() => jog(0, -1)}
        >
          <Arrow turn={180} />
        </button>
      </div>
      <div className="stack">
        <dl className="position">
          <dt>{t('Pisau')}</dt>
          <dd>
            {length(head[0])} × {length(head[1])} {unit}
          </dd>
          <dt>{t('Awal potong')}</dt>
          <dd>
            {length(origin[0])} × {length(origin[1])} {unit}
          </dd>
        </dl>
        <SelectField
          label={t('Langkah geser')}
          value={step}
          onChange={onStep}
          options={STEPS.map((mm) => [mm, `${length(mm)} ${unit}`] as const)}
        />
      </div>
      <div className="stack">
        <button type="button" disabled={busy || moving} onClick={onSetOrigin}>
          {t('Mulai potong dari sini')}
        </button>
        <button type="button" disabled={busy} onClick={onResync}>
          {t('Saya sudah tekan Origin di mesin')}
        </button>
        <button type="button" className="cuts" disabled={busy || moving} onClick={onTest}>
          {t('Tes huruf F')}
        </button>
        <button type="button" className="cuts" disabled={busy || moving} onClick={onTestBox}>
          {t('Tes kotak 15 cm')}
        </button>
      </div>
      <Info topic={t('Posisi pisau')}>
        <p>{t('Pisau selalu terangkat saat digeser dari sini.')}</p>
        <p>{t('“Mulai potong dari sini” menjadikan posisi pisau sekarang pojok kanan depan bahan.')}</p>
        <p>
          {t(
            '“Saya sudah tekan Origin di mesin” dipakai setelah menekan tombol Origin di panel mesin, supaya posisi di app ikut kembali ke nol.',
          )}
        </p>
        <p>{t('Tes huruf F memotong huruf F berukuran 2 × 3 cm.')}</p>
        <p>
          {t(
            'Tes kotak memotong kotak 15 × 15 cm untuk diukur dengan penggaris. Isi hasilnya di Pengaturan mesin, bagian Kalibrasi ukuran.',
          )}
        </p>
      </Info>
      {details && <p className="details">{t('Info USB: {details}', { details })}</p>}
    </section>
  );
}

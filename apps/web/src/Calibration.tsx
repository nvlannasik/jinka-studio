import { calibrate, TEST_BOX_MM } from '@jinka/core';
import { useState } from 'react';
import { LengthField } from './fields';
import { t } from './i18n';
import type { Change, Settings } from './settings';
import { format } from './text';

/** More than this is a wrong reading, or a machine that needs another kind of repair. */
const MAX_ERROR_MM = 10;
/** Closer than a ruler can tell. */
const RULER_MM = 0.25;

/** From the measured test box to the right number of machine units per mm. */
export function Calibration({
  settings: s,
  onSettings,
}: {
  settings: Settings;
  onSettings: Change<Settings>;
}) {
  const [across, setAcross] = useState(TEST_BOX_MM);
  const [along, setAlong] = useState(TEST_BOX_MM);
  const [done, setDone] = useState('');
  const isExact = [across, along].every((mm) => Math.abs(mm - TEST_BOX_MM) < RULER_MM);
  const feedIsX = s.feedAxis === 'x';
  const unit = s.displayUnit;

  function apply() {
    const [x, y] = feedIsX ? [along, across] : [across, along];
    const [unitX, unitY] = [calibrate(s.unitX, TEST_BOX_MM, x), calibrate(s.unitY, TEST_BOX_MM, y)];
    onSettings({ unitX, unitY });
    // Measured with the old units, so it must not be applied twice.
    setAcross(TEST_BOX_MM);
    setAlong(TEST_BOX_MM);
    setDone(
      t('Koreksi dipakai: X {x} dan Y {y}. Potong kotaknya sekali lagi untuk memastikan.', {
        x: format(unitX, 3),
        y: format(unitY, 3),
      }),
    );
  }

  return (
    <div className="calibration">
      <h2>{t('Kalibrasi ukuran')}</h2>
      <p className="hint">
        {t('Potong “Tes kotak 15 cm”, lalu ukur kotaknya. Kaki panjang huruf F di dalamnya searah gulungan.')}
      </p>
      <div className="grid">
        <LengthField
          unit={unit}
          label={t('Terukur kiri-kanan')}
          value={across}
          min={TEST_BOX_MM - MAX_ERROR_MM}
          max={TEST_BOX_MM + MAX_ERROR_MM}
          onChange={setAcross}
        />
        <LengthField
          unit={unit}
          label={t('Terukur searah gulungan')}
          value={along}
          min={TEST_BOX_MM - MAX_ERROR_MM}
          max={TEST_BOX_MM + MAX_ERROR_MM}
          onChange={setAlong}
        />
      </div>
      <button type="button" disabled={isExact} onClick={apply}>
        {t('Pakai koreksi')}
      </button>
      {done && (
        <p className="hint" role="note">
          {done}
        </p>
      )}
    </div>
  );
}

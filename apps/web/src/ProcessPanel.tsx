import type { Job } from '@jinka/core';
import { CircleCheck, LoaderCircle, OctagonX, TriangleAlert } from 'lucide-react';
import { t } from './i18n';
import { Rich } from './Rich';
import { format, formatDuration } from './text';

/** Something the machine is doing, or has just done. */
export interface Run {
  title: string;
  /** What to show on the material, when that is what is being cut. */
  job: Job | null;
  phase: 'running' | 'stopping' | 'done' | 'cancelled' | 'failed';
  /** How far the blade is thought to be, 0 to 1. */
  ratio: number;
  /** Seconds, or null when nobody knows. */
  left: number | null;
  /** The machine has everything, so nothing can be held back anymore. */
  isSent: boolean;
  /** It takes no data. */
  isStalled: boolean;
  /** Seconds. */
  took: number;
}

interface ProcessPanelProps {
  run: Run;
  onCancel: () => void;
  onReconnect: () => void;
  onClose: () => void;
}

export function ProcessPanel({ run, onCancel, onReconnect, onClose }: ProcessPanelProps) {
  const { phase, ratio } = run;
  const percent = `${format(Math.floor(ratio * 100), 0)}%`;
  if (phase === 'done')
    return (
      <section className="process" aria-label={t('Proses mesin')}>
        <p className="outcome">
          <CircleCheck size={20} aria-hidden="true" />
          <span>
            <strong>{t('Selesai dalam {time}.', { time: formatDuration(run.took) })}</strong>{' '}
            {t('Pastikan pisau sudah berhenti sebelum mengambil bahan.')}
          </span>
          <button type="button" onClick={onClose}>
            {t('Tutup')}
          </button>
        </p>
      </section>
    );
  if (phase === 'cancelled' || phase === 'failed')
    return (
      <section className="process" aria-label={t('Proses mesin')}>
        <h2 data-bad="true">
          <TriangleAlert size={20} aria-hidden="true" />
          {phase === 'cancelled'
            ? t('Dibatalkan di sekitar {percent}', { percent })
            : t('Terputus di sekitar {percent}', { percent })}
        </h2>
        <ol>
          <li>
            {t('Tunggu sampai mesin benar-benar diam. Kalau masih bergerak, tekan Offline/Pause di mesin.')}
          </li>
          <li>{t('Lepaskan kertasnya. Kalau pisau masih menancap, matikan mesin dulu.')}</li>
          <li>{t('Tekan Reset di mesin, lalu pasang bahannya lagi.')}</li>
          <li>{t('Hubungkan lagi dan atur ulang awal potong, karena posisi pisau tidak diketahui lagi.')}</li>
        </ol>
        <div className="pair">
          <button type="button" className="strong" onClick={onReconnect}>
            {t('Hubungkan lagi')}
          </button>
          <button type="button" onClick={onClose}>
            {t('Tutup')}
          </button>
        </div>
      </section>
    );
  const isStopping = phase === 'stopping';
  return (
    <section className="process" aria-label={t('Proses mesin')}>
      <div className="going">
        <h2>
          <LoaderCircle className="spin" size={20} aria-hidden="true" />
          {isStopping ? t('Membatalkan') : run.title}
        </h2>
        <p className="percent">{percent}</p>
        <progress max={1} value={ratio} aria-label={t('Yang sudah dikerjakan')} />
        <p className="hint" data-bad={run.isStalled}>
          {isStopping
            ? t('Menunggu gerakan terakhir, lalu pisau diangkat.')
            : run.isStalled
              ? t('Mesin tidak menerima data. Mungkin sedang Offline/Pause.')
              : run.isSent
                ? t('Data terakhir sudah di mesin. Untuk berhenti sekarang, tekan Offline/Pause di mesin.')
                : run.left === null
                  ? t('Dikirim tanpa jeda, jadi sisa waktunya tidak diketahui.')
                  : t('Sisa sekitar {time}, menurut perhitungan.', { time: formatDuration(run.left) })}
        </p>
      </div>
      <div className="halt">
        <button type="button" className="stop" disabled={isStopping || run.isSent} onClick={onCancel}>
          <OctagonX size={19} aria-hidden="true" />
          {t('Batalkan')}
        </button>
        <p className="hint">
          <Rich
            text={t(
              'Kertas nyangkut? Tekan **Offline/Pause** di mesin dulu, itu yang paling cepat. Setelah dibatalkan dari sini, pisau masih bisa bergerak beberapa detik.',
            )}
          />
        </p>
      </div>
    </section>
  );
}

import type { Job } from '@jinka/core';
import { CircleCheck, LoaderCircle, OctagonX, TriangleAlert } from 'lucide-react';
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
      <section className="process" aria-label="Proses mesin">
        <p className="outcome">
          <CircleCheck size={20} aria-hidden="true" />
          <span>
            <strong>Selesai dalam {formatDuration(run.took)}.</strong> Pastikan pisau sudah berhenti sebelum
            mengambil bahan.
          </span>
          <button type="button" onClick={onClose}>
            Tutup
          </button>
        </p>
      </section>
    );
  if (phase === 'cancelled' || phase === 'failed')
    return (
      <section className="process" aria-label="Proses mesin">
        <h2 data-bad="true">
          <TriangleAlert size={20} aria-hidden="true" />
          {phase === 'cancelled' ? 'Dibatalkan' : 'Terputus'} di sekitar {percent}
        </h2>
        <ol>
          <li>Tunggu sampai mesin benar-benar diam. Kalau masih bergerak, tekan Offline/Pause di mesin.</li>
          <li>Lepaskan kertasnya. Kalau pisau masih menancap, matikan mesin dulu.</li>
          <li>Tekan Reset di mesin, lalu pasang bahannya lagi.</li>
          <li>Hubungkan lagi dan atur ulang awal potong, karena posisi pisau tidak diketahui lagi.</li>
        </ol>
        <div className="pair">
          <button type="button" className="strong" onClick={onReconnect}>
            Hubungkan lagi
          </button>
          <button type="button" onClick={onClose}>
            Tutup
          </button>
        </div>
      </section>
    );
  const isStopping = phase === 'stopping';
  return (
    <section className="process" aria-label="Proses mesin">
      <div className="going">
        <h2>
          <LoaderCircle className="spin" size={20} aria-hidden="true" />
          {isStopping ? 'Membatalkan' : run.title}
        </h2>
        <p className="percent">{percent}</p>
        <progress max={1} value={ratio} aria-label="Yang sudah dikerjakan" />
        <p className="hint" data-bad={run.isStalled}>
          {isStopping
            ? 'Menunggu gerakan terakhir, lalu pisau diangkat.'
            : run.isStalled
              ? 'Mesin tidak menerima data. Mungkin sedang Offline/Pause.'
              : run.isSent
                ? 'Data terakhir sudah di mesin. Untuk berhenti sekarang, tekan Offline/Pause di mesin.'
                : run.left === null
                  ? 'Dikirim tanpa jeda, jadi sisa waktunya tidak diketahui.'
                  : `Sisa sekitar ${formatDuration(run.left)}, menurut perhitungan.`}
        </p>
      </div>
      <div className="halt">
        <button type="button" className="stop" disabled={isStopping || run.isSent} onClick={onCancel}>
          <OctagonX size={19} aria-hidden="true" />
          Batalkan
        </button>
        <p className="hint">
          Kertas nyangkut? Tekan <strong>Offline/Pause</strong> di mesin dulu, itu yang paling cepat. Setelah
          dibatalkan dari sini, pisau masih bisa bergerak beberapa detik.
        </p>
      </div>
    </section>
  );
}

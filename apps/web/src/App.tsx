import {
  type Box,
  bounds,
  buildJob,
  type Command,
  EncodeError,
  type EncodeOptions,
  encode,
  frameToolpath,
  MAX_FEED_MM,
  type Path,
  type Point,
  testShape,
  toolpath,
  toPlt,
} from '@jinka/core';
import {
  MachineSession,
  openSerialPort,
  openSimulator,
  openUsbDevice,
  requestUsbDevice,
  type SessionEvent,
  SLOWDOWN,
} from '@jinka/transport';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Inspector } from './Inspector';
import { importSvg } from './importSvg';
import { MachinePanel } from './MachinePanel';
import { Preview } from './Preview';
import {
  loadSettings,
  type Placement,
  reachOf,
  type Settings,
  saveSettings,
  toJobOptions,
  toMachine,
  toPacing,
} from './settings';
import { TextPanel } from './TextPanel';
import { explainProblem, format, formatDuration, formatLength, type Limits } from './text';
import { useTextDesign } from './useTextDesign';

interface Design {
  name: string;
  paths: Path[];
  notes: string[];
  box: Box;
}
const EMPTY: Placement = { width: 0, height: 0, rotate: 0, mirror: false, copies: 1 };
const round1 = (n: number) => Math.max(0.1, Math.round((n || 1) * 10) / 10);
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [mode, setMode] = useState<'svg' | 'text'>('svg');
  const [svg, setSvg] = useState<Design | null>(null);
  const [svgPlacement, setPlacement] = useState(EMPTY);
  const [textScale, setTextScale] = useState(1);
  const [status, setStatus] = useState({
    text: 'Buka file SVG, atau hubungkan mesin lalu tes huruf F.',
    bad: false,
  });
  const [progress, setProgress] = useState(0);
  const [details, setDetails] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const device = useRef<USBDevice | SerialPort | null>(null);

  const say = (text: string, bad = false) => setStatus({ text, bad });
  const onEvent = (e: SessionEvent) => {
    if (e.type === 'state') setMachine(e.state);
    else if (e.type === 'progress') setProgress(e.ratio);
    else if (e.type === 'stalled') {
      const fix =
        settings.link === 'usb'
          ? 'nyalakan sinyal aktivasi serial di Pengaturan mesin'
          : 'ubah Flow control ke "Tidak ada"';
      say(
        `Mesin belum menerima data. Pastikan mesin online. Jika diam sejak awal, tekan Stop kirim, ${fix}, lalu hubungkan ulang.`,
        true,
      );
    } else if (e.action === 'send')
      say(`Pengiriman terputus: ${e.reason}. Cek kabel, lalu hubungkan ulang.`, true);
    else {
      const reason = e.reason === 'timeout' ? 'mesin tidak menerima data' : e.reason;
      say(`Pisau tidak bisa digeser: ${reason}. Pastikan mesin online, lalu hubungkan ulang.`, true);
    }
  };
  const latestOnEvent = useRef(onEvent);
  latestOnEvent.current = onEvent;
  const [session] = useState(() => new MachineSession((e) => latestOnEvent.current(e)));
  const [machine, setMachine] = useState(session.state);

  const changeSettings = (change: Partial<Settings>) => setSettings((s) => ({ ...s, ...change }));
  useEffect(() => saveSettings(settings), [settings]);

  useEffect(() => {
    const controller = new AbortController();
    const unplugged = (gone: unknown) => {
      if (!device.current || gone !== device.current) return;
      device.current = null;
      session.unplugged();
      setStatus({ text: 'Kabel mesin terlepas. Pasang lagi, lalu hubungkan ulang.', bad: true });
    };
    navigator.usb?.addEventListener('disconnect', (e) => unplugged(e.device), { signal: controller.signal });
    navigator.serial?.addEventListener('disconnect', (e) => unplugged(e.target), {
      signal: controller.signal,
    });
    return () => controller.abort();
  }, [session]);

  const fail = (e: unknown) => say(messageOf(e), true);
  const text = useTextDesign(mode === 'text', fail);
  const textDesign = useMemo((): Design | null => {
    if (!text.outlines?.paths.length) return null;
    const { paths, missing } = text.outlines;
    const notes = missing.length ? [`Font ini tidak punya huruf: ${missing.join(' ')}`] : [];
    return { name: 'teks', paths, notes, box: bounds(paths) };
  }, [text.outlines]);
  const design = mode === 'text' ? textDesign : svg;
  // Text keeps its letter size while it is edited, so its measures follow from the scale.
  const placement = useMemo(
    () =>
      mode === 'text' && textDesign
        ? {
            ...svgPlacement,
            width: round1(textDesign.box.w * textScale),
            height: round1(textDesign.box.h * textScale),
          }
        : svgPlacement,
    [mode, textDesign, textScale, svgPlacement],
  );

  /** Changes one measure; the other follows, so the design is never stretched. */
  function resize(side: 'width' | 'height', mm: number) {
    if (!design) return;
    const { w, h } = design.box;
    if (mode === 'text') setTextScale(mm / (side === 'width' ? w : h));
    else if (w <= 0 || h <= 0) setPlacement((p) => ({ ...p, [side]: mm }));
    else if (side === 'width') setPlacement((p) => ({ ...p, width: mm, height: round1((mm * h) / w) }));
    else setPlacement((p) => ({ ...p, height: mm, width: round1((mm * w) / h) }));
  }

  const job = useMemo(
    () => (design ? buildJob(design.paths, toJobOptions(settings, placement, machine.origin)) : null),
    [design, settings, placement, machine.origin],
  );
  const ready = job && !job.problem;
  const pacing = toPacing(settings);
  const unit = settings.displayUnit;
  const reach = reachOf(settings);
  const limits: Limits = {
    width: settings.materialWidth <= reach - machine.origin[0] ? 'material' : 'machine',
    length:
      settings.isSheet && machine.origin[1] + settings.materialLength <= MAX_FEED_MM ? 'material' : 'machine',
  };

  async function openFile(file: File | undefined) {
    if (!file || machine.busy) return;
    try {
      const { paths, notes } = importSvg(await file.text());
      if (!paths.length) throw new Error(`Tidak ada garis vektor di SVG ini. ${notes.join(' ')}`);
      const box = bounds(paths);
      if (box.w <= 0 && box.h <= 0) throw new Error('Desain kosong.');
      setSvg({ name: file.name, paths, notes, box });
      setMode('svg');
      setPlacement((p) => ({ ...p, width: round1(box.w), height: round1(box.h) }));
      say('Desain siap. Periksa ukurannya sebelum memotong.');
    } catch (e) {
      say(messageOf(e), true);
    }
  }

  async function connect() {
    const { link, baudRate, flowControl, serialSignal } = settings;
    setDetails(undefined);
    try {
      if (link === 'simulator') session.attach(openSimulator());
      else if (link === 'usb') {
        if (!navigator.usb)
          return say(
            'Browser ini tidak mendukung WebUSB. Pakai Chrome atau Edge di komputer, atau Unduh .plt.',
            true,
          );
        const usb = await requestUsbDevice().catch(() => null);
        if (!usb) return say('Tidak ada perangkat yang dipilih.');
        const opened = await openUsbDevice(usb, { baudRate, serialSignal });
        device.current = usb;
        setDetails(opened.details);
        session.attach(opened);
      } else {
        if (!navigator.serial)
          return say(
            'Browser ini tidak mendukung Web Serial. Pakai Chrome atau Edge di komputer, atau Unduh .plt.',
            true,
          );
        const port = await navigator.serial.requestPort().catch(() => null);
        if (!port) return say('Tidak ada port yang dipilih.');
        const opened = await openSerialPort(port, { baudRate, flowControl });
        device.current = port;
        session.attach(opened);
      }
      say(
        link === 'simulator'
          ? 'Simulasi aktif. Tidak ada yang dikirim ke mesin.'
          : 'Mesin terhubung. Pasang bahan bekas, lalu tes huruf F.',
      );
    } catch (e) {
      say(
        `Mesin tidak bisa dibuka. Tutup software lain yang memakainya, lalu coba lagi. (${messageOf(e)})`,
        true,
      );
    }
  }

  async function disconnect() {
    device.current = null;
    await session.disconnect();
    say('Koneksi diputus.');
  }

  async function send(commands: Command[], done: string) {
    setProgress(0);
    say('Mengirim ke mesin.');
    const result = await session.send(commands, pacing);
    if (result === 'sent') say(done);
    if (result === 'stopped' && device.current !== null)
      say('Pengiriman dihentikan. Reset mesin sebelum menghubungkan lagi.');
    if (result === 'stopped' && settings.link === 'simulator')
      say('Simulasi dihentikan. Di mesin asli, Reset mesin sebelum menghubungkan lagi.');
  }
  /** For shapes that are not part of the job, which the encoder may still refuse. */
  function sendShape(shape: Point[], done: string, penUp = false) {
    const options: EncodeOptions = { ...toJobOptions(settings, placement, machine.origin), penUp };
    try {
      send(encode([shape], options), done);
    } catch (e) {
      if (!(e instanceof EncodeError)) throw e;
      say(explainProblem(e, unit, limits), true);
    }
  }
  const sent = 'Semua data terkirim. Tunggu mesin selesai memotong.';

  function download() {
    if (!ready) return;
    const url = URL.createObjectURL(new Blob([toPlt(job.commands)], { type: 'application/octet-stream' }));
    const firstLine = text.spec.text
      .trim()
      .split('\n')[0]!
      .replace(/[^\p{L}\p{N} _-]/gu, '');
    const name = `${mode === 'text' ? firstLine || 'teks' : svg!.name.replace(/\.svg$/i, '')}.plt`;
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  const notes = design?.notes ?? [];
  const seconds = job ? ((job.cutLength + job.travelLength) / pacing.speed) * SLOWDOWN : 0;

  return (
    <div className="app">
      <header>
        <h1>Jinka Studio</h1>
        <button type="button" disabled={machine.busy} onClick={() => fileInput.current?.click()}>
          Buka SVG
        </button>
        <button type="button" disabled={machine.busy} onClick={() => setMode('text')}>
          Tulis teks
        </button>
        <input
          ref={fileInput}
          data-testid="file"
          type="file"
          accept=".svg,image/svg+xml"
          hidden
          onChange={(e) => {
            openFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <span className="filename">{mode === 'svg' && svg?.name}</span>
        <span className="connection" data-on={machine.connected}>
          {!machine.connected
            ? 'Mesin belum terhubung'
            : settings.link === 'simulator'
              ? 'Simulasi'
              : 'Mesin terhubung'}
        </span>
        <button type="button" disabled={machine.busy} onClick={machine.connected ? disconnect : connect}>
          {machine.connected ? 'Putuskan' : 'Hubungkan mesin'}
        </button>
      </header>

      <main
        data-dragging={dragging}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          openFile(e.dataTransfer.files[0]);
        }}
      >
        <div className="stage">
          <Preview
            unit={unit}
            job={job}
            reach={reach}
            materialWidth={settings.materialWidth}
            materialLength={settings.isSheet ? settings.materialLength : null}
            margin={settings.margin}
            origin={machine.origin}
            head={machine.connected ? machine.head : null}
            frontView={settings.frontView}
          />
          {!design && mode === 'svg' && (
            <div className="empty">
              <p>Jatuhkan file SVG di sini</p>
              <div className="pair">
                <button type="button" onClick={() => fileInput.current?.click()}>
                  Pilih file
                </button>
                <button type="button" onClick={() => setMode('text')}>
                  Mulai dari teks
                </button>
              </div>
            </div>
          )}
          <p role="status" data-bad={status.bad}>
            {status.text}
          </p>
        </div>
        {machine.connected && (
          <MachinePanel
            unit={unit}
            state={machine}
            details={details}
            step={settings.jogStep}
            frontView={settings.frontView}
            onStep={(jogStep) => changeSettings({ jogStep })}
            onJog={(to) => session.jog(to, toMachine(settings))}
            onSetOrigin={() => {
              session.setOrigin();
              say('Awal potong diset ke posisi pisau sekarang.');
            }}
            onResync={() => {
              session.resync();
              say('Posisi di app disamakan dengan Origin mesin.');
            }}
            onTest={() => sendShape(toolpath(testShape(), settings.offset, settings.overcut), sent)}
          />
        )}
      </main>

      <aside>
        <div className="settings">
          {mode === 'text' && <TextPanel design={text} onError={fail} />}
          <Inspector
            settings={settings}
            onSettings={changeSettings}
            placement={placement}
            onPlacement={(change) => setPlacement((p) => ({ ...p, ...change }))}
            onResize={resize}
            hasDesign={!!design}
            connected={machine.connected}
          />
        </div>
        <footer>
          {job && (
            <dl className="stats">
              <div>
                <dt>Bahan terpakai</dt>
                <dd>
                  {formatLength(job.feedLength, unit)} {unit}
                </dd>
              </div>
              <div>
                <dt>Garis potong</dt>
                <dd>{format(job.cutLength / 1000, 2)} m</dd>
              </div>
              <div>
                <dt>Perkiraan waktu</dt>
                <dd>{formatDuration(seconds)}</dd>
              </div>
            </dl>
          )}
          {job?.problem && <p className="problem">{explainProblem(job.problem, unit, limits)}</p>}
          {notes.map((note) => (
            <p key={note} className="note">
              {note}
            </p>
          ))}
          {machine.busy ? (
            <>
              <progress max={1} value={progress} aria-label="Data terkirim" />
              <button type="button" className="stop" onClick={() => session.stop()}>
                Stop kirim
              </button>
              <p className="hint">
                Data yang sudah masuk ke mesin tetap terpotong. Darurat: tekan Offline/Pause di mesin atau
                matikan sakelarnya.
              </p>
            </>
          ) : (
            <>
              <button
                type="button"
                className="cut"
                disabled={!ready || !machine.connected || machine.moving}
                onClick={() => ready && send(job.commands, sent)}
              >
                Potong sekarang
              </button>
              <div className="pair">
                <button
                  type="button"
                  disabled={!ready || !machine.connected || machine.moving}
                  onClick={() =>
                    job &&
                    sendShape(
                      frameToolpath(job.paths),
                      'Pisau mengelilingi batas desain, lalu kembali ke awal potong.',
                      true,
                    )
                  }
                >
                  Keliling desain
                </button>
                <button type="button" disabled={!ready} onClick={download}>
                  Unduh .plt
                </button>
              </div>
            </>
          )}
        </footer>
      </aside>
    </div>
  );
}

import {
  bounds,
  buildJob,
  type Command,
  EncodeError,
  type EncodeOptions,
  encode,
  frameToolpath,
  MAX_FEED_MM,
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
import { MachineView } from './MachineView';
import { ObjectList } from './ObjectList';
import { Preview } from './Preview';
import {
  clampsFor,
  loadSettings,
  originOnRuler,
  ROLLER_BEHIND_MM,
  reachOf,
  type Settings,
  saveSettings,
  toJobOptions,
  toMachine,
  toPacing,
} from './settings';
import { TextPanel } from './TextPanel';
import { explainProblem, format, formatDuration, formatLength, type Limits } from './text';
import { nameOf, useDesign } from './useDesign';

const VIEWS = [
  ['material', 'Bahan'],
  ['machine', 'Mesin 3D'],
] as const;
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [status, setStatus] = useState({
    text: 'Tambah SVG atau teks, atau hubungkan mesin lalu tes huruf F.',
    bad: false,
  });
  const [view, setView] = useState<(typeof VIEWS)[number][0]>('material');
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
  const design = useDesign(fail);
  const { objects, selected, mirror, copies } = design;
  const job = useMemo(() => {
    const cut = objects.filter((o) => o.paths.length);
    return cut.length ? buildJob(cut, toJobOptions(settings, { mirror, copies }, machine.origin)) : null;
  }, [objects, mirror, copies, settings, machine.origin]);
  const clamps = useMemo(() => clampsFor(settings, machine.origin), [settings, machine.origin]);
  const shown = {
    job,
    objects,
    selectedId: selected?.id,
    onSelect: design.select,
    onMove: design.place,
    margin: settings.margin,
    origin: machine.origin,
    head: machine.connected ? machine.head : null,
  };
  const heldLength = settings.materialLength - ROLLER_BEHIND_MM;
  const ready = job && !job.problem;
  const pacing = toPacing(settings);
  const unit = settings.displayUnit;
  const reach = reachOf(settings);
  const limits: Limits = {
    width: settings.materialWidth <= reach - machine.origin[0] ? 'material' : 'machine',
    length:
      settings.isSheet && machine.origin[1] + settings.materialLength <= MAX_FEED_MM ? 'material' : 'machine',
  };

  /** Width left for objects, from the margin to the end of the material or the reach of the head. */
  const room = Math.min(settings.materialWidth, reach - machine.origin[0]) - settings.margin;
  const addText = () => design.addText(settings.gap, room).catch(fail);

  async function openFile(file: File | undefined) {
    if (!file || machine.busy) return;
    try {
      const { paths, notes } = importSvg(await file.text());
      if (!paths.length) throw new Error(`Tidak ada garis vektor di SVG ini. ${notes.join(' ')}`);
      const box = bounds(paths);
      if (box.w <= 0 && box.h <= 0) throw new Error('Desain kosong.');
      design.addSvg(file.name, { paths, notes }, settings.gap, room);
      say('SVG ditambahkan. Periksa ukurannya sebelum memotong.');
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
    const options: EncodeOptions = { ...toJobOptions(settings, design, machine.origin), penUp };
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
    const name = `${nameOf(objects[0]!)
      .replace(/\.svg$/i, '')
      .replace(/[^\p{L}\p{N} _-]/gu, '')}.plt`;
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  const notes = objects.flatMap((o) =>
    o.notes.map((note) => ({
      key: `${o.id} ${note}`,
      text: objects.length > 1 ? `${nameOf(o)}: ${note}` : note,
    })),
  );
  const seconds = job ? ((job.cutLength + job.travelLength) / pacing.speed) * SLOWDOWN : 0;

  return (
    <div className="app">
      <header>
        <h1>Jinka Studio</h1>
        <button type="button" disabled={machine.busy} onClick={() => fileInput.current?.click()}>
          Tambah SVG
        </button>
        <button type="button" disabled={machine.busy} onClick={addText}>
          Tambah teks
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
          {view === 'machine' ? (
            <MachineView
              {...shown}
              originRuler={originOnRuler(settings)}
              materialWidth={settings.materialWidth}
              materialLength={settings.isSheet ? settings.materialLength : null}
              clamps={clamps}
            />
          ) : (
            <Preview
              {...shown}
              unit={unit}
              reach={reach}
              materialWidth={settings.materialWidth}
              materialLength={settings.isSheet ? settings.materialLength : null}
              frontView={settings.frontView}
            />
          )}
          <fieldset className="segments views">
            <legend className="hidden">Tampilan</legend>
            {VIEWS.map(([id, name]) => (
              <label key={id}>
                <input type="radio" name="view" checked={view === id} onChange={() => setView(id)} />
                <span>{name}</span>
              </label>
            ))}
          </fieldset>
          {!objects.length && view === 'material' && (
            <div className="empty">
              <p>Jatuhkan file SVG di sini</p>
              <div className="pair">
                <button type="button" onClick={() => fileInput.current?.click()}>
                  Pilih file
                </button>
                <button type="button" onClick={addText}>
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
          {objects.length > 0 && <ObjectList design={design} />}
          {selected?.text && (
            <TextPanel
              key={selected.id}
              id={selected.id}
              spec={selected.text.spec}
              design={design}
              onError={fail}
            />
          )}
          <Inspector
            settings={settings}
            onSettings={changeSettings}
            design={design}
            connected={machine.connected}
            clamps={clamps}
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
              {settings.isSheet && !job.problem && (
                <div>
                  <dt>Sisa yang masih terjepit</dt>
                  <dd>
                    {formatLength(Math.max(0, heldLength - job.feedLength), unit)} {unit}
                  </dd>
                </div>
              )}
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
          {settings.isSheet && job && !job.problem && job.feedLength > heldLength && (
            <p className="note">
              Desain masuk ke {formatLength(ROLLER_BEHIND_MM, unit)} {unit} terakhir lembaran. Di sana bahan
              sudah lepas dari roller dan bisa bergeser. Geser desain ke depan, atau tempel bahan di alas yang
              lebih panjang.
            </p>
          )}
          {notes.map(({ key, text }) => (
            <p key={key} className="note">
              {text}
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

import {
  applyMatrix,
  bounds,
  buildJob,
  type Command,
  copyPlaces,
  cutUntil,
  dist,
  EncodeError,
  type EncodeOptions,
  encode,
  encodeDrawing,
  extent,
  footprint,
  liftBlade,
  MAX_FEED_MM,
  MAX_TOOL_MM,
  type Matrix,
  overlaps,
  type Path,
  type Point,
  placeOn,
  placePaths,
  RegisterError,
  register,
  runsOver,
  sameSheet,
  testBox,
  testShape,
  toolpath,
  toPlt,
  toSvg,
  unitsOf,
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
import {
  ImageDown,
  Info as InfoIcon,
  Layers,
  Scissors,
  Shapes,
  SlidersHorizontal,
  TriangleAlert,
} from 'lucide-react';
import { Tabs } from 'radix-ui';
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { loadCurrent, saveCurrent } from './autosave';
import { isPrintable, printBoxOf } from './colors';
import { ImagePanel } from './ImagePanel';
import { Inspector } from './Inspector';
import { setLanguage, t, tKnown } from './i18n';
import { importSvg } from './importSvg';
import { MachinePanel } from './MachinePanel';
import { coversMark, MARK_PLACES, marksOn, REGISTER_PROBLEMS } from './marks';
import { ObjectList } from './ObjectList';
import { Preview } from './Preview';
import { PrintCut } from './PrintCut';
import { PrintSheet } from './PrintSheet';
import { ProcessPanel, type Run } from './ProcessPanel';
import { artOf } from './pictures';
import { type Project, readProject, writeProject } from './project';
import { Rich } from './Rich';
import { SvgPanel } from './SvgPanel';
import {
  clampsFor,
  hasPrintedMarks,
  heldLengthOf,
  isPrintCut,
  loadSettings,
  originOnRuler,
  ROLLER_BEHIND_MM,
  reachOf,
  roomToPack,
  type Settings,
  saveSettings,
  toJobOptions,
  toMachine,
  toPacing,
} from './settings';
import { steadySleep } from './steadySleep';
import { loadArt, readArt } from './svgPicture';
import { TextPanel } from './TextPanel';
import { TopBar, type View } from './TopBar';
import { explainProblem, format, formatDuration, type Limits, messageOf, withUnit } from './text';
import { type DesignObject, nameOf, scaleOf, useDesign } from './useDesign';
import { useUpdate } from './useUpdate';

/** Loaded when it is first opened: three.js is as large as the rest of the app. */
const MachineView = lazy(() => import('./MachineView').then((m) => ({ default: m.MachineView })));
const TABS = [
  ['object', 'Objek', Shapes],
  ['material', 'Bahan', Layers],
  ['machine', 'Mesin', SlidersHorizontal],
] as const;
type Tab = (typeof TABS)[number][0];

/** Whether a print of one is also right for the other. */
const looksSame = (a: DesignObject, b: DesignObject) =>
  (Object.keys({ ...a, ...b }) as (keyof DesignObject)[]).every(
    (key) => key === 'hidden' || key === 'group' || a[key] === b[key],
  );

export function App() {
  const [settings, setSettings] = useState(loadSettings);
  // Before anything is written below. Everything is drawn again when this setting changes.
  setLanguage(settings.uiLanguage);
  const [status, setStatus] = useState({
    text: t('Tambah gambar, teks, atau bentuk, atau hubungkan mesin lalu tes huruf F.'),
    bad: false,
  });
  const [view, setView] = useState<View>('material');
  const [tab, setTab] = useState<Tab>('object');
  /** What the machine is doing. Stays until the user has seen how it ended. */
  const [run, setRun] = useState<Run | null>(null);
  const changeRun = (change: Partial<Run>) => setRun((r) => r && { ...r, ...change });
  /** The design that was just cut, until the rest of the material is used. */
  const [cut, setCut] = useState<{ length: number; ids: number[]; places: Point[] } | null>(null);
  const [details, setDetails] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const device = useRef<USBDevice | SerialPort | null>(null);

  const say = (text: string, bad = false) => setStatus({ text, bad });
  const onEvent = (e: SessionEvent) => {
    if (e.type === 'state') setMachine(e.state);
    else if (e.type === 'progress')
      changeRun({ ratio: e.ratio, left: e.left, isSent: e.isSent, isStalled: false });
    else if (e.type === 'stalled') {
      changeRun({ isStalled: true });
      const advice =
        settings.link === 'usb'
          ? t(
              'Mesin belum menerima data. Pastikan mesin online. Jika diam sejak awal, tekan Batalkan, nyalakan sinyal aktivasi serial di Pengaturan mesin, lalu hubungkan ulang.',
            )
          : t(
              'Mesin belum menerima data. Pastikan mesin online. Jika diam sejak awal, tekan Batalkan, ubah Flow control ke “Tidak ada”, lalu hubungkan ulang.',
            );
      say(advice, true);
    } else if (e.action === 'send')
      say(
        t('Pengiriman terputus: {reason}. Cek kabel, lalu hubungkan ulang.', { reason: tKnown(e.reason) }),
        true,
      );
    else {
      const reason = e.reason === 'timeout' ? t('mesin tidak menerima data') : tKnown(e.reason);
      say(
        t('Pisau tidak bisa digeser: {reason}. Pastikan mesin online, lalu hubungkan ulang.', { reason }),
        true,
      );
    }
  };
  const latestOnEvent = useRef(onEvent);
  latestOnEvent.current = onEvent;
  const [session] = useState(() => new MachineSession((e) => latestOnEvent.current(e), steadySleep));
  const [machine, setMachine] = useState(session.state);
  const hasUpdate = useUpdate();
  // Closing the window would stop the cut halfway.
  useEffect(() => {
    if (!machine.busy) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', ask);
    return () => removeEventListener('beforeunload', ask);
  }, [machine.busy]);

  const changeSettings = (change: Partial<Settings>) =>
    setSettings((s) => ({
      ...s,
      // Another size is another sheet.
      ...(('materialWidth' in change || 'materialLength' in change) && { hasMarks: false }),
      ...change,
    }));
  useEffect(() => saveSettings(settings), [settings]);

  const { theme, uiLanguage } = settings;
  const isDark =
    theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  // Before the pictures are drawn, which read their colors from the page.
  useLayoutEffect(() => {
    document.documentElement.lang = uiLanguage;
    document.documentElement.dataset.theme = theme;
    // The title bar of the installed app.
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = isDark
      ? '#17191e'
      : '#ffffff';
  }, [theme, isDark, uiLanguage]);

  useEffect(() => {
    const controller = new AbortController();
    const unplugged = (gone: unknown) => {
      if (!device.current || gone !== device.current) return;
      device.current = null;
      session.unplugged();
      setStatus({ text: t('Kabel mesin terlepas. Pasang lagi, lalu hubungkan ulang.'), bad: true });
    };
    navigator.usb?.addEventListener('disconnect', (e) => unplugged(e.device), { signal: controller.signal });
    navigator.serial?.addEventListener('disconnect', (e) => unplugged(e.target), {
      signal: controller.signal,
    });
    return () => controller.abort();
  }, [session]);

  const fail = (e: unknown) => say(messageOf(e), true);
  const design = useDesign(fail);
  const { objects, shown: active, chosen, selected, mirror, copies, fonts } = design;

  const { undo, redo } = design;

  const { materialWidth, isSheet, materialLength, margin, gap, weedBox, printCut, hasMarks } = settings;
  const snapshot = useMemo(
    () => async (): Promise<Project> => {
      const used = new Set(objects.map((o) => o.text?.spec.fontId));
      const own = fonts.filter((f) => f.group !== 'Bawaan' && used.has(f.id));
      return {
        objects,
        mirror,
        copies,
        material: { materialWidth, isSheet, materialLength, margin, gap, weedBox, printCut, hasMarks },
        fonts: await Promise.all(own.map(async ({ id, name, load }) => ({ id, name, data: await load() }))),
      };
    },
    [
      objects,
      mirror,
      copies,
      fonts,
      materialWidth,
      isSheet,
      materialLength,
      margin,
      gap,
      weedBox,
      printCut,
      hasMarks,
    ],
  );
  function openProject(project: Project, isRestore = false) {
    design.addFonts(project.fonts.map((f) => ({ ...f, group: 'Unggahan', load: async () => f.data })));
    design.load({ objects: project.objects, mirror: project.mirror, copies: project.copies }, isRestore);
  }

  // Nothing is saved before the last design is back, so an empty start cannot overwrite it.
  const [isRestored, setIsRestored] = useState(false);
  const restore = useRef((project: Project | null) => {
    if (project) openProject(project, true);
  });
  useEffect(() => {
    let isGone = false;
    loadCurrent()
      .then((project) => {
        if (!isGone) restore.current(project);
      })
      .catch(() =>
        setStatus({ text: t('Desain terakhir tidak bisa dipulihkan dari browser ini.'), bad: true }),
      )
      .finally(() => {
        if (!isGone) setIsRestored(true);
      });
    return () => {
      isGone = true;
    };
  }, []);
  useEffect(() => {
    if (!isRestored) return;
    let isStale = false;
    const timer = setTimeout(async () => {
      const project = await snapshot();
      // Private mode or full storage: the design then lasts until the page closes, and can be saved to a file.
      if (!isStale) await saveCurrent(project).catch(() => {});
    }, 300);
    return () => {
      isStale = true;
      clearTimeout(timer);
    };
  }, [isRestored, snapshot]);

  const isPrinted = isPrintCut(settings);
  const marks = useMemo(() => (hasPrintedMarks(settings) ? marksOn(settings) : []), [settings]);
  /** Where the blade was above the marks of the sheet that is in the machine now. */
  const [found, setFound] = useState<Point[]>([]);
  /** How that sheet lies, once it is known. */
  const [matrix, setMatrix] = useState<Matrix>();
  /** How it lay before another tool was put in. Still true if nobody moved it. */
  const [lastMatrix, setLastMatrix] = useState<Matrix>();
  const forgetMarks = () => {
    setFound([]);
    setMatrix(undefined);
  };
  const forgetSheet = () => {
    forgetMarks();
    setLastMatrix(undefined);
  };
  // Any of these means another sheet, or that the position of the head is counted anew.
  // biome-ignore lint/correctness/useExhaustiveDependencies: they are the reason to start again.
  useEffect(forgetSheet, [machine.connected, isPrinted, materialWidth, materialLength]);
  const job = useMemo(() => {
    const cut = objects.filter((o) => o.paths.length);
    return cut.some((o) => !o.printOnly && !o.hidden)
      ? buildJob(cut, toJobOptions(settings, { mirror, copies }, machine.origin, matrix))
      : null;
  }, [objects, mirror, copies, settings, machine.origin, matrix]);
  const [isPrinting, setIsPrinting] = useState(false);
  /** Also known when nothing is cut. */
  const places = useMemo<Point[]>(() => {
    const visible = active.filter((o) => o.paths.length);
    if (job || !visible.length) return job?.places ?? [[0, 0]];
    return copyPlaces(visible, { copies, gap, margin }, materialWidth);
  }, [job, active, copies, gap, margin, materialWidth]);
  /** What the last print was made of. Anything that is cut but not in there has no print below it. */
  const [printedFrom, setPrintedFrom] = useState<{ sheet: string; objects: DesignObject[] } | null>(null);
  const sheet = String([mirror, materialWidth, materialLength, margin, places]);
  const lacking =
    isPrinted && printedFrom
      ? active.filter((o) => !printedFrom.objects.some((before) => looksSame(before, o)))
      : [];
  const isOutdated =
    active.length > 0 &&
    ((isPrinted && printedFrom && printedFrom.sheet !== sheet) ||
      lacking.some((o) => printedFrom?.objects.some(({ id }) => id === o.id)));
  const printed = active.filter(isPrintable);
  const isOnSheet = printed.every((o) => {
    const { x, y, w, h } = printBoxOf(o, mirror, margin);
    return places.every(
      ([dx, dy]) => Math.min(x, y) >= 0 && x + dx + w <= materialWidth && y + dy + h <= materialLength,
    );
  });
  const printProblem = !printed.length
    ? t('Beri warna pada objek di tab Objek, atau tambahkan gambar.')
    : isPrinted && !job
      ? t('Semua objek hanya dicetak. Matikan pilihan di atas untuk mencetak tanpa tanda.')
      : !isOnSheet || (isPrinted && job?.problem)
        ? t('Desain belum muat di lembar ini.')
        : coversMark(printed, places, mirror, margin, settings.bleed, marks)
          ? t('Ada objek yang menutupi tanda cetak. Geser menjauh dari pojok lembar.')
          : undefined;

  const penProblem = !job
    ? t('Belum ada garis yang akan dipotong.')
    : job.problem
      ? t('Desain belum muat di lembar ini.')
      : coversMark(active, places, mirror, margin, 0, marks)
        ? t('Ada objek yang menutupi tanda cetak. Geser menjauh dari pojok lembar.')
        : !machine.connected
          ? t('Hubungkan mesin dulu.')
          : machine.busy || machine.moving
            ? t('Tunggu mesin selesai.')
            : hasMarks && !matrix
              ? lastMatrix
                ? t('Catat tanda 1 dengan pulpen dulu.')
                : t('Catat ketiga tanda dengan pulpen dulu.')
              : undefined;

  const clamps = useMemo(() => clampsFor(settings, machine.origin), [settings, machine.origin]);
  /** The middle of the material, and its other edge with the same margin. */
  const snapLines = useMemo(() => {
    const width = Math.min(materialWidth, reachOf(settings) - machine.origin[0]);
    return {
      x: { end: width - 2 * margin, center: width / 2 - margin },
      y: isSheet
        ? { end: materialLength - ROLLER_BEHIND_MM - 2 * margin, center: materialLength / 2 - margin }
        : null,
    };
  }, [settings, machine.origin, materialWidth, isSheet, materialLength, margin]);
  /** What is hidden lies where it was cut, so it can only be shown again or removed. */
  const isLocked = chosen.some((o) => o.hidden);
  /** How far the design on the screen is cut. */
  const live = useMemo(
    () => (machine.busy && run?.job ? cutUntil(run.job.paths, run.ratio) : null),
    [machine.busy, run?.job, run?.ratio],
  );
  const shown = {
    job,
    cutPaths: live?.done ?? null,
    places,
    mirror,
    objects,
    chosen: isLocked || machine.busy ? [] : chosen,
    onSelect: design.select,
    onMove: design.move,
    onTurn: design.turn,
    onRotate: design.rotate,
    onResize: design.resizeCorner,
    margin: settings.margin,
    gap: settings.gap,
    snapLines,
    theme,
    origin: machine.origin,
    head: live
      ? ([machine.origin[0] + live.at[0], machine.origin[1] + live.at[1]] as Point)
      : machine.connected
        ? machine.head
        : null,
  };
  const heldLength = heldLengthOf(settings);
  const ready = job && !job.problem;
  const canCut = ready && machine.connected && !machine.busy && !machine.moving && (!isPrinted || matrix);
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
  const addText = () => {
    setTab('object');
    return design.addText(settings.gap, room).catch(fail);
  };

  const duplicate = (from: DesignObject[]) => {
    if (!from.length) return;
    design.duplicate(from, settings.gap, room);
    setTab('object');
  };

  const isFromFront = view === 'machine' || settings.frontView;
  function onKey(e: KeyboardEvent) {
    if (e.defaultPrevented || e.altKey || machine.busy) return;
    const key = e.key.toLowerCase();
    const target = e.target as Element;
    const isTyping = target.closest?.('textarea, input[type="text"], input[type="number"]');
    if (e.metaKey || e.ctrlKey) {
      if (key === 'z' && !e.shiftKey) undo();
      else if (key === 'z' || key === 'y') redo();
      else if (key === 'd') {
        if (!e.repeat) duplicate(chosen);
      } else if (key === 'g') {
        if (e.shiftKey) design.ungroup();
        else if (unitsOf(chosen).length > 1) design.group();
      } else if (key === 'a' && !isTyping) {
        design.select(active.map((o) => o.id));
      } else return;
      e.preventDefault();
      return;
    }
    // Where these keys already have a meaning, or seem to: after a jog button the arrows would be taken for the blade.
    if (
      target.closest?.('input, textarea, select, [role="tablist"], [role="dialog"], [role="menu"], .machine')
    )
      return;
    if (!chosen.length) return;
    if (key === 'delete' || key === 'backspace') {
      if (!e.repeat) design.remove(chosen.map((o) => o.id));
    } else {
      if (isLocked) return;
      const way = { arrowleft: [1, 0], arrowright: [-1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[key];
      if (!way) return;
      // As seen on the screen. From the front, left and up are away from the start of the cut.
      const mm = (e.shiftKey ? 10 : 1) * (isFromFront ? 1 : -1);
      const place = (from: number, by: number) => Math.max(0, Math.round((from + by * mm) * 10) / 10);
      const { x, y } = extent(chosen);
      design.move(chosen, { across: place(x, way[0]!), along: place(y, way[1]!) });
    }
    e.preventDefault();
  }
  const latestOnKey = useRef(onKey);
  latestOnKey.current = onKey;
  useEffect(() => {
    const listen = (e: KeyboardEvent) => latestOnKey.current(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  async function openFile(file: File | undefined) {
    if (!file || machine.busy) return;
    try {
      if (file.name.toLowerCase().endsWith('.jinka')) {
        const project = readProject(await file.text());
        openProject(project);
        changeSettings(project.material);
        return say(t('Proyek dibuka. Klik Urungkan untuk kembali ke desain sebelumnya.'));
      }
      if (/\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)) {
        setTab('object');
        await design.addImage(file.name, new Uint8Array(await file.arrayBuffer()), settings.gap, room);
        return say(t('Gambar ditambahkan. Periksa garis potong dan ukurannya sebelum memotong.'));
      }
      const text = await file.text();
      const { paths, notes, view } = importSvg(text);
      if (!paths.length)
        throw new Error([t('Tidak ada garis vektor di SVG ini.'), ...notes.map(tKnown)].join(' '));
      const box = bounds(paths);
      if (box.w <= 0 && box.h <= 0) throw new Error(t('Desain kosong.'));
      const { art, isColorful } = await readArt(text, view);
      await loadArt(art);
      const svg = { art, lines: paths, cut: 'all' as const, distance: 0, isColored: isColorful };
      setTab('object');
      design.addSvg(file.name, { paths, notes }, svg, settings.gap, room);
      say(t('SVG ditambahkan. Periksa ukurannya sebelum memotong.'));
    } catch (e) {
      say(messageOf(e), true);
    }
  }

  /** `isFull` fills the sheet with copies. */
  function arrange(isFull: boolean) {
    const { length, ...room } = roomToPack(settings, machine.origin);
    if (design.pack({ ...room, ...(isFull && { fillLength: length }) }))
      say(
        isFull
          ? t('Lembar dipenuhi. Bagian yang lepas dari roller dibiarkan kosong.')
          : t('Susunan paling hemat dipakai.'),
      );
    else say(t('Tidak muat di bahan ini. Kecilkan objek atau jarak dari tepi bahan.'), true);
  }

  function placeSheet(found: Matrix) {
    setMatrix(found);
    // Only where the head waits, and where the sheet is drawn. The cut follows the marks.
    session.setOrigin([Math.max(0, found[4]), Math.max(0, found[5])]);
  }
  function recordMark() {
    const next = [...found, machine.head];
    if (next.length < 3) {
      setFound(next);
      return say(
        t('Tanda {n} dicatat. Lanjut ke tanda {place}.', {
          n: next.length,
          place: t(MARK_PLACES[next.length]!),
        }),
      );
    }
    try {
      const { matrix, scale, degrees } = register(marks, next);
      setFound(next);
      placeSheet(matrix);
      // Three marks that are all off by as much fit together perfectly, so this is the only sign of it.
      const moved = lastMatrix ? dist(placeOn(lastMatrix, marks[0]!), next[0]!) : 0;
      say(
        [
          t('Letak cetakan ditemukan: ukuran {size}%, miring {tilt}°.', {
            size: format(scale * 100),
            tilt: format(Math.abs(degrees)),
          }),
          moved > MAX_TOOL_MM
            ? t(
                'Lembarnya bergeser {length} dari tempatnya tadi. Kalau lembar itu tidak dipindah, tandanya salah catat: klik Catat ulang.',
                { length: withUnit(moved, unit) },
              )
            : t('Cek dulu dengan Keliling desain.'),
        ].join(' '),
      );
    } catch (e) {
      if (!(e instanceof RegisterError)) throw e;
      forgetMarks();
      say(`${t(REGISTER_PROBLEMS[e.code])} ${t('Catat lagi dari tanda pertama.')}`, true);
    }
  }
  /** The one mark that was recorded is enough, because the sheet is still where it was. */
  function keepSheet() {
    if (!lastMatrix || !found[0]) return;
    try {
      const { matrix, moved } = sameSheet(lastMatrix, marks[0]!, found[0]);
      placeSheet(matrix);
      say(
        t(
          'Letak lembar diketahui. Ujung alat ini berbeda {length} dari yang tadi, dan itu sudah diperhitungkan. Cek dulu dengan Keliling desain.',
          { length: withUnit(moved, unit) },
        ),
      );
    } catch (e) {
      if (!(e instanceof RegisterError)) throw e;
      forgetMarks();
      say(
        t(
          'Tanda 1 tercatat {length} dari tempatnya. Klik Geser ke tanda 1, tepatkan ujungnya di tanda +, lalu catat lagi.',
          { length: withUnit(e.mm ?? 0, unit) },
        ),
        true,
      );
    }
  }
  /** Close to the next mark, as if the sheet lies as straight or tilted as before. The rest is up to the user. */
  function goToMark() {
    const [first, next] = [marks[0], marks[found.length]];
    if (!first || !next) return;
    const before: Matrix = lastMatrix ?? [1, 0, 0, 1, 0, 0];
    const [x, y] = placeOn(before, next);
    // From the first mark on, that one tells where the sheet is.
    const from = placeOn(before, first);
    const [atX, atY] = found[0] ?? from;
    session.jog([x + atX - from[0], y + atY - from[1]], toMachine(settings));
  }

  async function connect() {
    const { link, baudRate, flowControl, serialSignal } = settings;
    setDetails(undefined);
    try {
      if (link === 'simulator') session.attach(openSimulator());
      else if (link === 'usb') {
        if (!navigator.usb)
          return say(
            t('Browser ini tidak mendukung WebUSB. Pakai Chrome atau Edge di komputer, atau Unduh .plt.'),
            true,
          );
        const usb = await requestUsbDevice().catch(() => null);
        if (!usb) return say(t('Tidak ada perangkat yang dipilih.'));
        const opened = await openUsbDevice(usb, { baudRate, serialSignal });
        device.current = usb;
        setDetails(opened.details);
        session.attach(opened);
      } else {
        if (!navigator.serial)
          return say(
            t('Browser ini tidak mendukung Web Serial. Pakai Chrome atau Edge di komputer, atau Unduh .plt.'),
            true,
          );
        const port = await navigator.serial.requestPort().catch(() => null);
        if (!port) return say(t('Tidak ada port yang dipilih.'));
        const opened = await openSerialPort(port, { baudRate, flowControl });
        device.current = port;
        session.attach(opened);
      }
      say(
        link === 'simulator'
          ? t('Simulasi aktif. Tidak ada yang dikirim ke mesin.')
          : t('Mesin terhubung. Pasang bahan bekas, lalu tes huruf F.'),
      );
    } catch (e) {
      const usb = e instanceof Error && typeof e.cause === 'string' ? e.cause : '';
      say(
        t('Mesin tidak bisa dibuka. Tutup software lain yang memakainya, lalu coba lagi. ({reason})', {
          reason: [messageOf(e), usb && t('Info USB: {details}', { details: usb })]
            .filter(Boolean)
            .join('. '),
        }),
        true,
      );
    }
  }

  async function disconnect() {
    device.current = null;
    await session.disconnect();
    say(t('Koneksi diputus.'));
  }

  async function send(title: string, commands: Command[], done: string, design: typeof cut = null) {
    const since = performance.now();
    const running = { ratio: 0, left: null, isSent: false, isStalled: false, took: 0 };
    setRun({ title, job: design && job, phase: 'running', ...running });
    setCut(null);
    say(t('Mengirim ke mesin.'));
    const result = await session.send(commands, pacing, liftBlade(toMachine(settings)));
    // Without its cable the machine was not stopped by the user.
    const isUnplugged = settings.link !== 'simulator' && device.current === null;
    if (result === 'sent' && pacing.enabled)
      changeRun({ phase: 'done', took: (performance.now() - since) / 1000 });
    else if (result === 'sent' || result === 'refused') setRun(null);
    else changeRun({ phase: result === 'failed' || isUnplugged ? 'failed' : 'cancelled' });
    if (result === 'sent') {
      say(done);
      setCut(design);
    }
    if (result === 'stopped' && device.current !== null)
      say(t('Pengiriman dihentikan. Reset mesin sebelum menghubungkan lagi.'));
    if (result === 'stopped' && settings.link === 'simulator')
      say(t('Simulasi dihentikan. Di mesin asli, Reset mesin sebelum menghubungkan lagi.'));
    return result;
  }
  /** The sheet stays as it is, with its marks. Another tool may come next, so the marks are recorded again. */
  function reuseSheet() {
    if (!cut) return;
    design.hide(cut.ids, cut.places, cut.ids);
    design.select([]);
    changeSettings({ hasMarks: true });
    setCut(null);
    forgetMarks();
    setLastMatrix(matrix);
    // Nothing that is still to come is on it. The copies are objects of their own now.
    setPrintedFrom({ sheet: String([mirror, materialWidth, materialLength, margin, [[0, 0]]]), objects: [] });
    say(t('Yang sudah dipotong disembunyikan. Tambahkan objek baru di tempat yang kosong.'));
  }
  function continueAfterCut() {
    if (!cut) return;
    const { length: cutLength } = cut;
    session.advanceOrigin(cutLength);
    setCut(null);
    if (!isSheet) return say(t('Awal potong dipindah ke belakang potongan tadi.'));
    const left = Math.max(10, materialLength - cutLength);
    changeSettings({ materialLength: left });
    say(
      t('Awal potong dipindah ke belakang potongan tadi. Sisa lembaran {length}.', {
        length: withUnit(left, unit),
      }),
    );
  }
  /** For shapes that are not part of the job, which the encoder may still refuse. */
  function sendShapes(title: string, shapes: Point[][], done: string, penUp = false) {
    const options: EncodeOptions = { ...toJobOptions(settings, design, machine.origin), penUp };
    try {
      send(title, encode(shapes, options), done);
    } catch (e) {
      if (!(e instanceof EncodeError)) throw e;
      say(explainProblem(e, unit, limits), true);
    }
  }
  const sent = t('Semua data terkirim. Tunggu mesin selesai memotong.');
  const sendTest = (shapes: Path[]) =>
    sendShapes(
      t('Sedang memotong tes'),
      shapes.map((shape) => toolpath(shape, settings.offset, settings.overcut)),
      sent,
    );

  /** Does what the printer would do, with a pen in place of the blade. */
  async function drawSheet() {
    if (!job || penProblem) return;
    try {
      const art = await Promise.all(
        active.map(async (o) => placePaths(o, o.paths.length ? await artOf(o) : [], mirror)),
      );
      const onSheet = places.flatMap(([dx, dy]) =>
        applyMatrix(art.flat(), [1, 0, 0, 1, margin + dx, margin + dy]),
      );
      const options = toJobOptions(settings, { mirror, copies }, machine.origin, matrix);
      const commands = encodeDrawing(hasMarks ? [] : marks, onSheet, job.paths, options);
      // The sheet may be taken out, and the blade never sits exactly where the pen was.
      forgetMarks();
      setLastMatrix(matrix ?? [1, 0, 0, 1, ...machine.origin]);
      setPrintedFrom({ sheet, objects: active });
      const result = await send(
        t('Sedang menggambar dengan pulpen'),
        commands,
        t(
          'Semua data terkirim. Tunggu pulpen selesai, ganti pulpen dengan pisau, lalu klik Geser ke tanda 1.',
        ),
      );
      // Only half of it is on the sheet.
      if (result !== 'sent') setPrintedFrom(printedFrom);
    } catch (e) {
      if (e instanceof EncodeError) say(explainProblem(e, unit, limits), true);
      else fail(e);
    }
  }

  function download(content: BlobPart, type: string, extension: string, object = objects[0]) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const name = (object ? nameOf(object) : t('desain'))
      .replace(/\.(svg|png|jpe?g|webp|gif|bmp)$/i, '')
      .replace(/[^\p{L}\p{N} _-]/gu, '');
    Object.assign(document.createElement('a'), {
      href: url,
      download: `${name || t('desain')}.${extension}`,
    }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  async function save() {
    try {
      download(writeProject(await snapshot()), 'application/json', 'jinka');
      say(t('Proyek disimpan ke folder unduhan.'));
    } catch (e) {
      fail(e);
    }
  }

  const used = objects.filter((o) => o.hidden && o.paths.length).map(footprint);
  // It is cut last, so it is the last line of the job.
  const weedLine = weedBox && job ? bounds(job.paths.slice(-1)) : null;
  const isWeedBoxOverUsed =
    weedLine !== null && used.some((u) => runsOver(weedLine, { ...u, x: u.x + margin, y: u.y + margin }));
  const covering = active.filter((o) => {
    const box = footprint(o);
    return (
      o.paths.length > 0 &&
      places.some(([dx, dy]) => used.some((u) => overlaps({ ...box, x: box.x + dx, y: box.y + dy }, u)))
    );
  });
  const notes = active.flatMap((o) =>
    o.notes.map((note) => ({
      key: `${o.id} ${note}`,
      text: objects.length > 1 ? `${nameOf(o)}: ${tKnown(note)}` : tKnown(note),
    })),
  );
  const named = (some: DesignObject[]) =>
    some.length > 1 ? t('{n} objek', { n: some.length }) : nameOf(some[0]!);
  const printOnly = active.filter((o) => o.printOnly);
  const seconds = job ? ((job.cutLength + job.travelLength) / pacing.speed) * SLOWDOWN : 0;

  return (
    <div className="app">
      <TopBar
        onUpdate={
          hasUpdate
            ? () => say(t('Versi baru siap. Tutup semua jendela Jinka Studio, lalu buka lagi.'))
            : undefined
        }
        view={view}
        onView={setView}
        isEmpty={!objects.length}
        busy={machine.busy}
        connected={machine.connected}
        isSimulator={settings.link === 'simulator'}
        isDark={isDark}
        onNew={() => {
          design.clear();
          changeSettings({ hasMarks: false });
          say(t('Desain dikosongkan. Klik Urungkan untuk mengembalikannya.'));
        }}
        onOpen={() => projectInput.current?.click()}
        onSave={save}
        onUndo={design.canUndo && !machine.busy ? undo : undefined}
        onRedo={design.canRedo && !machine.busy ? redo : undefined}
        onTheme={() => changeSettings({ theme: isDark ? 'light' : 'dark' })}
        onConnect={machine.connected ? disconnect : connect}
      />
      <input
        ref={projectInput}
        data-testid="project-file"
        type="file"
        accept=".jinka"
        hidden
        onChange={(e) => {
          openFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={fileInput}
        data-testid="file"
        type="file"
        accept=".svg,.png,.jpg,.jpeg,.webp"
        hidden
        onChange={(e) => {
          openFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <ObjectList
        design={design}
        unit={unit}
        onUnit={(displayUnit) => changeSettings({ displayUnit })}
        language={uiLanguage}
        onLanguage={(uiLanguage) => {
          changeSettings({ uiLanguage });
          setLanguage(uiLanguage);
          say(t('Bahasa diganti.'));
        }}
        busy={machine.busy}
        onAddImage={() => fileInput.current?.click()}
        onAddText={addText}
        onAddShape={(kind, radius) => {
          setTab('object');
          design.addShape(kind, radius, settings.gap, room);
        }}
        onDuplicate={duplicate}
        onHide={(id) => {
          design.hide(
            [id],
            places,
            active.map((o) => o.id),
          );
          // It leaves room on a sheet that was printed or drawn already.
          if (isPrinted && printedFrom) changeSettings({ hasMarks: true });
        }}
        onSelect={(ids) => {
          design.select(ids);
          setTab('object');
        }}
      />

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
        <div className="stage" data-view={view}>
          {/* What is on the screen is what is being cut, so it must not change meanwhile. */}
          <div key={uiLanguage} className="picture" inert={machine.busy}>
            {view === 'machine' ? (
              <Suspense fallback={null}>
                <MachineView
                  {...shown}
                  originRuler={originOnRuler(settings)}
                  materialWidth={settings.materialWidth}
                  materialLength={settings.isSheet ? settings.materialLength : null}
                  clamps={clamps}
                />
              </Suspense>
            ) : (
              <Preview
                {...shown}
                unit={unit}
                reach={reach}
                materialWidth={settings.materialWidth}
                materialLength={settings.isSheet ? settings.materialLength : null}
                frontView={settings.frontView}
                mirror={mirror}
                marks={marks}
              />
            )}
          </div>
          {!objects.length && view === 'material' && (
            <div className="empty">
              <ImageDown size={40} strokeWidth={1.5} aria-hidden="true" />
              <p>{t('Jatuhkan SVG, PNG, atau JPG di sini')}</p>
              <div className="pair">
                <button type="button" className="strong" onClick={() => fileInput.current?.click()}>
                  {t('Pilih file')}
                </button>
                <button type="button" onClick={addText}>
                  {t('Mulai dari teks')}
                </button>
              </div>
            </div>
          )}
          <p role="status" data-bad={status.bad}>
            {status.bad ? (
              <TriangleAlert size={17} aria-hidden="true" />
            ) : (
              <InfoIcon size={17} aria-hidden="true" />
            )}
            <span>{status.text}</span>
          </p>
        </div>
        {run && (
          <ProcessPanel
            run={run}
            onCancel={() => {
              changeRun({ phase: 'stopping' });
              session.stop();
            }}
            onReconnect={() => {
              setRun(null);
              connect();
            }}
            onClose={() => setRun(null)}
          />
        )}
        {machine.connected && !machine.busy && (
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
              setCut(null);
              say(t('Awal potong diset ke posisi pisau sekarang.'));
            }}
            onResync={() => {
              session.resync();
              setCut(null);
              forgetSheet();
              say(t('Posisi di app disamakan dengan Origin mesin.'));
            }}
            onTest={() => sendTest([testShape()])}
            onTestBox={() => sendTest(testBox())}
          />
        )}
      </main>

      <aside>
        <Tabs.Root
          className="tabs"
          inert={machine.busy}
          value={tab}
          onValueChange={(value) => setTab(value as Tab)}
        >
          <Tabs.List className="tablist" aria-label={t('Setelan')}>
            {TABS.map(([id, name, Icon]) => (
              <Tabs.Trigger key={id} value={id}>
                <Icon size={16} aria-hidden="true" />
                {t(name)}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <Tabs.Content key={tab} className="settings" value={tab} tabIndex={-1}>
            {tab === 'object' && isLocked && (
              <section>
                <p className="hint">
                  {t(
                    'Objek ini disembunyikan, jadi tidak dicetak, tidak dipotong, dan tidak bisa diubah. Klik ikon mata di daftar objek untuk menampilkannya lagi.',
                  )}
                </p>
              </section>
            )}
            {tab === 'object' && !isLocked && selected?.image && (
              <ImagePanel
                key={selected.id}
                id={selected.id}
                spec={selected.image}
                onSaveSvg={() => {
                  if (!selected.paths.length) return say(t('Belum ada garis potong untuk disimpan.'), true);
                  download(
                    toSvg(selected.paths, selected.width / selected.box.w),
                    'image/svg+xml',
                    'svg',
                    selected,
                  );
                  say(t('Garis potong gambar ini disimpan sebagai SVG.'));
                }}
                design={design}
                unit={unit}
              />
            )}
            {tab === 'object' && !isLocked && selected?.svg && (
              <SvgPanel
                key={selected.id}
                id={selected.id}
                spec={selected.svg}
                scale={scaleOf(selected)}
                unit={unit}
                design={design}
              />
            )}
            {tab === 'object' && !isLocked && selected?.text && (
              <TextPanel
                key={selected.id}
                id={selected.id}
                spec={selected.text.spec}
                scale={selected.text.scale}
                unit={unit}
                design={design}
                onError={fail}
              />
            )}
            {!(tab === 'object' && isLocked) && (
              <Inspector
                tab={tab}
                isFromFront={isFromFront}
                within={{ x: 0, y: 0, w: snapLines.x.end, h: snapLines.y?.end ?? null }}
                settings={settings}
                onSettings={changeSettings}
                design={design}
                connected={machine.connected}
                clamps={clamps}
                onArrange={arrange}
              />
            )}
            {tab === 'material' && (
              <PrintCut
                settings={settings}
                onSettings={changeSettings}
                problem={printProblem}
                hasColor={printed.some((o) => !o.image)}
                penProblem={penProblem}
                onDraw={drawSheet}
                onPrint={() => {
                  // With marks it can be cut later.
                  if (marks.length) setPrintedFrom({ sheet, objects: active });
                  if (isPrinted) {
                    // It is in the printer now, not in the machine.
                    forgetSheet();
                  }
                  setIsPrinting(true);
                }}
              />
            )}
          </Tabs.Content>
        </Tabs.Root>
        <footer>
          {job && (
            <dl className="stats">
              <div>
                <dt>{t('Bahan terpakai')}</dt>
                <dd>{withUnit(job.feedLength, unit)}</dd>
              </div>
              {settings.isSheet && !job.problem && (
                <div>
                  <dt>{t('Sisa yang masih terjepit')}</dt>
                  <dd>{withUnit(Math.max(0, heldLength - job.feedLength), unit)}</dd>
                </div>
              )}
              <div>
                <dt>{t('Garis potong')}</dt>
                <dd>{format(job.cutLength / 1000, 2)} m</dd>
              </div>
              <div>
                <dt>{t('Perkiraan waktu')}</dt>
                <dd>{formatDuration(seconds)}</dd>
              </div>
            </dl>
          )}
          {job?.problem && <p className="problem">{explainProblem(job.problem, unit, limits)}</p>}
          {settings.isSheet && job && !job.problem && job.feedLength > heldLength && (
            <p className="note">
              {t(
                'Desain masuk ke {length} terakhir lembaran. Di sana bahan sudah lepas dari roller dan bisa bergeser. Geser desain ke depan, atau tempel bahan di alas yang lebih panjang.',
                { length: withUnit(ROLLER_BEHIND_MM, unit) },
              )}
            </p>
          )}
          {settings.kind === 'polyflex' && job && !mirror && (
            <div className="problem">
              <p>{t('Polyflex dipotong dari sisi belakang, jadi desainnya harus dicerminkan.')}</p>
              <button type="button" onClick={design.toggleMirror}>
                {t('Cerminkan desain')}
              </button>
            </div>
          )}
          {settings.kind !== 'polyflex' && job && mirror && (
            <p className="note">{t('Desain sedang dicerminkan, padahal bahannya bukan polyflex.')}</p>
          )}
          {notes.map(({ key, text }) => (
            <p key={key} className="note">
              {text}
            </p>
          ))}
          {(
            [
              [printOnly.filter(isPrintable), '{name} hanya dicetak, jadi tidak ikut dipotong.'],
              [
                printOnly.filter((o) => o.paths.length && !isPrintable(o)),
                '{name} belum diberi warna, jadi tidak dicetak dan tidak dipotong.',
              ],
            ] as const
          ).map(
            ([which, what]) =>
              which.length > 0 && (
                <p key={what} className="note">
                  {t(what, { name: named(which) })}
                </p>
              ),
          )}
          {covering.length > 0 && (
            <p className="note">
              {t(
                '{name} menimpa objek yang disembunyikan. Kalau tempat itu sudah dipotong, geser atau klik Susun hemat.',
                {
                  name: named(covering),
                },
              )}
            </p>
          )}
          {isWeedBoxOverUsed && (
            <p className="note">
              {t(
                'Kotak weeding melewati objek yang disembunyikan. Kalau tempat itu sudah dipotong, matikan Kotak weeding di tab Bahan.',
              )}
            </p>
          )}
          {isOutdated ? (
            <p className="problem">
              {t('Desain berubah sejak terakhir dicetak. Cetak ulang, atau urungkan perubahannya.')}
            </p>
          ) : (
            lacking.length > 0 && (
              <p className="note">
                {[
                  t('{name} belum ada di lembar ini. Cetak atau gambar dulu di tab Bahan, baru dipotong.', {
                    name: named(lacking),
                  }),
                  active.length > lacking.length &&
                    t('Kalau yang lama sudah dipotong, sembunyikan dengan ikon mata.'),
                  penProblem && t('Sebelum bisa digambar dengan pulpen: {problem}', { problem: penProblem }),
                ]
                  .filter(Boolean)
                  .join(' ')}
              </p>
            )
          )}
          {isPrinted && machine.connected && !machine.busy && (
            <div className="note marks">
              {matrix ? (
                <p>{t('Letak cetakan sudah diketahui.')}</p>
              ) : lastMatrix && found.length === 1 ? (
                <p>
                  <Rich
                    text={t(
                      'Tanda 1 dicatat. Kalau lembarnya tidak dipindah, itu sudah cukup. Kalau sempat dilepas, lanjut ke tanda silang **{place}**.',
                      { place: t(MARK_PLACES[1]) },
                    )}
                  />
                </p>
              ) : (
                <p>
                  <Rich
                    text={t(
                      'Tanda {n} dari 3: geser pisau tepat di atas tanda silang **{place}**, lalu catat.',
                      { n: found.length + 1, place: t(MARK_PLACES[found.length] ?? MARK_PLACES[0]) },
                    )}
                  />
                </p>
              )}
              <div className="pair">
                {!matrix && lastMatrix && found.length === 1 && (
                  <button type="button" className="strong" disabled={machine.moving} onClick={keepSheet}>
                    {t('Lembar tidak dipindah')}
                  </button>
                )}
                {!matrix && (found.length > 0 || lastMatrix) && (
                  <button type="button" disabled={machine.moving} onClick={goToMark}>
                    {t('Geser ke tanda {n}', { n: found.length + 1 })}
                  </button>
                )}
                {!matrix && (
                  <button type="button" disabled={machine.moving} onClick={recordMark}>
                    {t('Catat tanda {n}', { n: found.length + 1 })}
                  </button>
                )}
                {found.length > 0 && (!matrix || lastMatrix) && (
                  <button type="button" onClick={forgetMarks}>
                    {t('Catat ulang')}
                  </button>
                )}
                {(matrix || (lastMatrix && !found.length)) && (
                  <button type="button" onClick={forgetSheet}>
                    {matrix ? t('Lembar baru') : t('Lembar dilepas')}
                  </button>
                )}
              </div>
            </div>
          )}
          <button
            type="button"
            className="cut"
            disabled={!canCut}
            onClick={() =>
              canCut &&
              send(t('Sedang memotong'), job.commands, sent, {
                length: job.feedLength,
                ids: active.map((o) => o.id),
                places,
              })
            }
          >
            <Scissors size={19} aria-hidden="true" />
            {t('Potong sekarang')}
          </button>
          {machine.connected && cut && (
            <button
              type="button"
              disabled={machine.moving}
              onClick={isPrinted ? reuseSheet : continueAfterCut}
            >
              {isPrinted ? t('Pakai sisa lembar ini') : t('Lanjut di sisa bahan')}
            </button>
          )}
          <div className="pair">
            <button
              type="button"
              disabled={!canCut}
              onClick={() =>
                job &&
                sendShapes(
                  t('Sedang mengelilingi desain'),
                  [job.frame],
                  t('Pisau mengelilingi batas desain, lalu kembali ke awal potong.'),
                  true,
                )
              }
            >
              {t('Keliling desain')}
            </button>
            <button
              type="button"
              disabled={!ready}
              onClick={() => ready && download(toPlt(job.commands), 'application/octet-stream', 'plt')}
            >
              {t('Unduh .plt')}
            </button>
          </div>
        </footer>
      </aside>
      {isPrinting && (
        <PrintSheet
          objects={active}
          places={places}
          bleed={settings.bleed}
          mirror={mirror}
          margin={margin}
          width={materialWidth}
          length={materialLength}
          marks={isPrinted && hasMarks ? [] : marks}
          onDone={() => setIsPrinting(false)}
        />
      )}
    </div>
  );
}

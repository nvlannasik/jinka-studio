import { extent, unitsOf } from '@jinka/core';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  Group,
  MousePointerClick,
  Paperclip,
  RotateCw,
  Ungroup,
} from 'lucide-react';
import { Calibration } from './Calibration';
import { ColorPanel } from './ColorPanel';
import { CheckField, LengthField, NumberField, SelectField } from './fields';
import { IconButton, shortcut } from './IconButton';
import { Info } from './Info';
import {
  type Change,
  changeKind,
  KINDS,
  MATERIALS,
  RULER_END_MM,
  RULER_ZERO_MM,
  type Settings,
} from './settings';
import { format, formatLength } from './text';
import type { Design } from './useDesign';

interface InspectorProps {
  tab: 'object' | 'material' | 'machine';
  settings: Settings;
  onSettings: Change<Settings>;
  design: Design;
  /** Whether left on the screen is away from the start of the cut. */
  isFromFront: boolean;
  /** Room on the material, from the margin. A roll has no length. */
  within: { x: number; y: number; w: number; h: number | null };
  connected: boolean;
  /** On the ruler of the machine. */
  clamps: number[];
  onArrange: (isFull: boolean) => void;
}

const QUARTERS = [0, 90, 180, 270];

/** Of a tilted object the place is rarely a round number. */
const hundredth = (mm: number) => Math.round(mm * 100) / 100;
const tenth = (mm: number) => Math.round(mm * 10) / 10;

const CUSTOM = 'Ukuran sendiri';
const list = new Intl.ListFormat('id-ID');

export function Inspector({
  tab,
  settings: s,
  onSettings: set,
  design,
  isFromFront,
  within,
  connected,
  clamps,
  onArrange,
}: InspectorProps) {
  const { chosen, selected: p } = design;
  const id = p?.id ?? 0;
  const all = chosen.length ? extent(chosen) : { x: 0, y: 0, w: 0, h: 0 };
  const units = unitsOf(chosen).length;
  /** The width or height of several objects together. */
  const resizeAll = (scale: number) =>
    design.resizeCorner(chosen, { x: 1, y: 1 }, scale, `size ${chosen.map((o) => o.id)}`);
  const align = (axis: 'x' | 'y', side: 'start' | 'center' | 'end') => {
    // Left and up are away from the start of the cut when seen from the front.
    const edge = side === 'center' ? 'center' : (side === 'start') === isFromFront ? 'max' : 'min';
    design.align(axis, edge, units > 1 ? all : { ...within, h: within.h ?? 0 });
  };
  const isRoll = units < 2 && within.h === null;
  const known = MATERIALS.find(
    ([, width, length]) =>
      s.materialWidth === width && (s.isSheet ? s.materialLength === length : length === undefined),
  );
  const kind = KINDS.find(([id]) => id === s.kind)?.[1].toLowerCase();
  const size = (mm: number) => formatLength(mm, s.displayUnit);
  return (
    <>
      {tab === 'object' && !chosen.length && (
        <section className="nothing">
          <MousePointerClick size={28} strokeWidth={1.5} aria-hidden="true" />
          <p>Tambahkan gambar atau teks, lalu atur ukuran dan posisinya di sini.</p>
        </section>
      )}
      {tab === 'object' && chosen.length > 0 && (
        <section>
          <div className="heading">
            <h2>{chosen.length > 1 ? `${chosen.length} objek dipilih` : 'Rata dan grup'}</h2>
            <Info topic="Rata dan grup">
              <p>
                Shift + klik untuk memilih beberapa objek, atau tarik kotak di area kosong. Saat tampilan
                diperbesar, tahan Shift sambil menarik.
              </p>
              <p>
                Satu objek atau satu grup diratakan terhadap bahan. Beberapa objek diratakan satu sama lain.
              </p>
              <p>
                Grup bergerak dan disusun sebagai satu gambar. Klik dua kali, atau pilih lewat daftar, untuk
                mengubah satu objek di dalamnya.
              </p>
            </Info>
          </div>
          <div className="aligns">
            <IconButton icon={AlignStartVertical} label="Rata kiri" onClick={() => align('x', 'start')} />
            <IconButton icon={AlignCenterVertical} label="Rata tengah" onClick={() => align('x', 'center')} />
            <IconButton icon={AlignEndVertical} label="Rata kanan" onClick={() => align('x', 'end')} />
            <span className="divider" />
            <IconButton
              icon={AlignStartHorizontal}
              label="Rata atas"
              disabled={isRoll}
              onClick={() => align('y', 'start')}
            />
            <IconButton
              icon={AlignCenterHorizontal}
              label="Rata tengah tegak"
              disabled={isRoll}
              onClick={() => align('y', 'center')}
            />
            <IconButton
              icon={AlignEndHorizontal}
              label="Rata bawah"
              disabled={isRoll}
              onClick={() => align('y', 'end')}
            />
          </div>
          {chosen.length > 1 && (
            <div className="pair">
              {units > 1 ? (
                <button type="button" title={shortcut('G')} onClick={design.group}>
                  <Group size={17} aria-hidden="true" />
                  Jadikan grup
                </button>
              ) : (
                <button type="button" title={`⇧${shortcut('G')}`} onClick={design.ungroup}>
                  <Ungroup size={17} aria-hidden="true" />
                  Pisahkan grup
                </button>
              )}
              <button type="button" onClick={design.turn}>
                <RotateCw size={17} aria-hidden="true" />
                Putar 90°
              </button>
            </div>
          )}
        </section>
      )}
      {tab === 'object' && chosen.length > 0 && (
        <section>
          <div className="heading">
            <h2>Ukuran dan posisi</h2>
            <Info topic="Ukuran">
              <p>
                Berlaku untuk objek yang dipilih. Lebar dan tinggi dihitung sebelum objek diputar.
                Perbandingannya terkunci, kecuali untuk bentuk.
              </p>
              <p>
                Untuk memutar bebas, arahkan mouse sedikit di luar sudut objek sampai penunjuknya menjadi
                panah melengkung, lalu tarik. Tahan Shift untuk kelipatan 15°. Klik tombol panah bulat untuk
                memutar 90°.
              </p>
              <p>
                Posisi dihitung dari pojok kanan depan bahan ke tepi objek. Objek juga bisa digeser langsung
                di pratinjau.
              </p>
            </Info>
          </div>
          <div className="grid">
            <LengthField
              unit={s.displayUnit}
              label="Lebar"
              value={p ? p.width : tenth(all.w)}
              min={0.1}
              max={5000}
              onChange={(mm) => (p ? design.resize(id, 'width', mm) : resizeAll(mm / all.w))}
            />
            <LengthField
              unit={s.displayUnit}
              label="Tinggi"
              value={p ? p.height : tenth(all.h)}
              min={0.1}
              max={5000}
              onChange={(mm) => (p ? design.resize(id, 'height', mm) : resizeAll(mm / all.h))}
            />
          </div>
          {p?.shape && (
            <>
              <CheckField
                checked={p.shape.isLocked}
                onChange={(isLocked) => design.changeShape(id, { isLocked })}
              >
                Kunci perbandingan lebar dan tinggi
              </CheckField>
              {p.shape.kind === 'box' && (
                <div className="grid">
                  <LengthField
                    unit={s.displayUnit}
                    label="Sudut bulat"
                    value={p.shape.radius}
                    min={0}
                    max={5000}
                    onChange={(radius) => design.changeShape(id, { radius })}
                  />
                </div>
              )}
            </>
          )}
          {p && (
            <fieldset>
              <legend>Putar</legend>
              <div className="segments">
                {QUARTERS.map((rotate) => (
                  <label key={rotate}>
                    <input
                      type="radio"
                      name="rotate"
                      checked={p.rotate === rotate}
                      onChange={() => design.setAngle(id, rotate)}
                    />
                    <span>{rotate}°</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {p && (
            <div className="grid">
              <NumberField
                label="Sudut"
                unit="°"
                value={hundredth(p.rotate)}
                min={0}
                max={360}
                onChange={(degrees) => design.setAngle(id, degrees)}
              />
            </div>
          )}
          <div className="grid">
            <LengthField
              unit={s.displayUnit}
              label="Dari tepi kanan"
              value={hundredth(s.margin + all.x)}
              min={s.margin}
              max={5000}
              onChange={(mm) => design.move(chosen, { across: mm - s.margin })}
            />
            <LengthField
              unit={s.displayUnit}
              label="Dari tepi depan"
              value={hundredth(s.margin + all.y)}
              min={s.margin}
              max={5000}
              onChange={(mm) => design.move(chosen, { along: mm - s.margin })}
            />
          </div>
        </section>
      )}

      {tab === 'object' && chosen.length > 0 && <ColorPanel design={design} />}

      {tab === 'material' && (
        <>
          <section>
            <div className="heading">
              <h2>Bahan</h2>
              <Info topic="Bahan">
                <p>
                  Tepi kanan bahan dihitung dari awal potong. Geser pisau ke pojok kanan depan bahan, lalu
                  klik “Mulai potong dari sini”.
                </p>
                <p>
                  Origin di penggaris mesin tetap 9,5 cm, kecuali Origin ditekan saat pisau tidak di ujung
                  kanan. Isi angka penggaris di posisi pisau itu.
                </p>
                <p>
                  Saran letak klip menghindari angka 37 cm, karena di sana tidak ada roller. Lihat gambarnya
                  di tampilan Mesin 3D.
                </p>
                <p>
                  Untuk lembaran, sekitar 2 cm terakhir sudah lepas dari roller saat dipotong. Bagian itu
                  digelapkan di gambar, jadi biarkan kosong.
                </p>
              </Info>
            </div>
            <SelectField
              label="Jenis bahan"
              value={s.kind}
              options={KINDS}
              onChange={(kind) => set(changeKind(s, kind))}
            />
            <SelectField
              label="Ukuran bahan"
              value={known?.[0] ?? CUSTOM}
              onChange={(name) => {
                const chosen = MATERIALS.find(([n]) => n === name);
                if (!chosen) return;
                const [, materialWidth, materialLength] = chosen;
                set({ materialWidth, isSheet: !!materialLength, ...(materialLength && { materialLength }) });
              }}
              options={[
                ...(known ? [] : [[CUSTOM, CUSTOM] as const]),
                ...MATERIALS.map(([name, width, length]) =>
                  length
                    ? ([
                        name,
                        `${name} (${size(width)} x ${size(length)} ${s.displayUnit})`,
                        'Lembaran',
                      ] as const)
                    : ([name, name, 'Gulungan'] as const),
                ),
              ]}
            />
            <div className="grid">
              <LengthField
                unit={s.displayUnit}
                label="Lebar bahan"
                value={s.materialWidth}
                min={10}
                max={RULER_END_MM - RULER_ZERO_MM}
                onChange={(materialWidth) => set({ materialWidth })}
              />
              <LengthField
                unit={s.displayUnit}
                label="Jarak dari tepi bahan"
                value={s.margin}
                min={0}
                max={500}
                onChange={(margin) => set({ margin })}
              />
            </div>
            <LengthField
              unit={s.displayUnit}
              label="Origin di penggaris mesin"
              value={s.originRuler}
              min={RULER_ZERO_MM}
              max={RULER_END_MM - 10}
              onChange={(originRuler) => set({ originRuler })}
            />
            <CheckField checked={s.isSheet} onChange={(isSheet) => set({ isSheet })}>
              Bahan lembaran, bukan gulungan
            </CheckField>
            {s.isSheet && (
              <LengthField
                unit={s.displayUnit}
                label="Panjang bahan"
                value={s.materialLength}
                min={10}
                max={5000}
                onChange={(materialLength) => set({ materialLength })}
              />
            )}
            <p className="clamps">
              <Paperclip size={16} aria-hidden="true" />
              <span>
                {clamps.length
                  ? `Taruh klip di angka ${list.format(clamps.map((mm) => `${format(mm / 10)} cm`))} di penggaris mesin.`
                  : 'Bahan terlalu sempit untuk dijepit di sini. Geser menjauh dari angka 37 cm.'}
              </span>
            </p>
          </section>

          <section>
            <div className="heading">
              <h2>Susunan</h2>
              <Info topic="Susunan">
                <p>
                  Jumlah menyalin seluruh desain. Salinan disusun dari kanan ke kiri, lalu pindah baris kalau
                  lebar bahan tidak cukup.
                </p>
                <p>
                  Susun hemat memindahkan objek, dan memutarnya 90° kalau perlu, supaya bahan yang terpakai
                  paling pendek. Objek yang saling menumpuk dianggap satu gambar dan tetap bersama.
                </p>
                <p>Penuhi lembar mengisi lembaran dengan salinan sebanyak yang muat.</p>
                <p>Kotak weeding memudahkan mengupas sisa vinyl. Kotaknya dipotong paling akhir.</p>
                <p>
                  Cermin membalik seluruh desain kiri-kanan. Nyalakan untuk polyflex, karena dipotong dari
                  sisi belakang.
                </p>
              </Info>
            </div>
            <div className="grid">
              <NumberField
                label="Jumlah"
                unit="buah"
                value={design.copies}
                min={1}
                max={500}
                onChange={(copies) => design.setCopies(Math.floor(copies))}
              />
              <LengthField
                unit={s.displayUnit}
                label="Jarak antar-stiker"
                value={s.gap}
                min={0}
                max={500}
                onChange={(gap) => set({ gap })}
              />
            </div>
            <div className="pair">
              <button type="button" disabled={!design.objects.length} onClick={() => onArrange(false)}>
                Susun hemat
              </button>
              <button
                type="button"
                disabled={!design.objects.length || !s.isSheet}
                title={s.isSheet ? undefined : 'Hanya untuk bahan lembaran'}
                onClick={() => onArrange(true)}
              >
                Penuhi lembar
              </button>
            </div>
            <CheckField checked={design.mirror} onChange={design.toggleMirror}>
              Cermin seluruh desain (wajib untuk polyflex)
            </CheckField>
            <CheckField checked={s.weedBox} onChange={(weedBox) => set({ weedBox })}>
              Kotak weeding di sekeliling desain
            </CheckField>
          </section>
        </>
      )}

      {tab === 'machine' && (
        <>
          <section>
            <div className="heading">
              <h2>Pisau</h2>
              <Info topic="Pisau">
                <p>
                  Offset adalah jarak ujung pisau dari porosnya. Kalau sudut hasil potong membulat atau
                  berekor, sesuaikan angka ini.
                </p>
                <p>Overcut melebihkan potongan melewati titik awal, supaya bentuk benar-benar menutup.</p>
                <p>Untuk pulpen, isi keduanya 0.</p>
                <p>
                  Kecepatan dan tekanan panel hanya catatan, tidak dikirim ke mesin. Kecepatannya juga dipakai
                  untuk memperkirakan waktu. Semua angka di bagian ini diingat untuk tiap jenis bahan.
                </p>
              </Info>
            </div>
            <div className="grid">
              <NumberField
                label="Kecepatan di panel"
                unit="mm/s"
                value={s.panelSpeed}
                min={5}
                max={800}
                onChange={(panelSpeed) => set({ panelSpeed })}
              />
              <NumberField
                label="Tekanan di panel"
                unit="gram"
                value={s.panelForce}
                min={0}
                max={1000}
                onChange={(panelForce) => set({ panelForce })}
              />
            </div>
            <p className="hint">
              {s.panelForce
                ? `Samakan panel mesin dengan angka ini sebelum memotong ${kind}.`
                : `Belum ada catatan tekanan untuk ${kind}. Isi setelah tes potongnya berhasil.`}
            </p>
            <div className="grid">
              <NumberField
                label="Offset pisau"
                unit="mm"
                value={s.offset}
                min={0}
                max={2}
                step={0.05}
                onChange={(offset) => set({ offset })}
              />
              <NumberField
                label="Overcut"
                unit="mm"
                value={s.overcut}
                min={0}
                max={10}
                step={0.1}
                onChange={(overcut) => set({ overcut })}
              />
            </div>
            <CheckField checked={s.controlOn} onChange={(controlOn) => set({ controlOn })}>
              Atur kecepatan dan tekanan dari sini
            </CheckField>
            {s.controlOn && (
              <div className="grid">
                <NumberField
                  label="Kecepatan"
                  unit="mm/s"
                  value={s.speed}
                  min={10}
                  max={800}
                  step={10}
                  onChange={(speed) => set({ speed })}
                />
                <NumberField
                  label="Tekanan"
                  unit="gram"
                  value={s.force}
                  min={10}
                  max={500}
                  step={5}
                  onChange={(force) => set({ force })}
                />
                <SelectField
                  label="Satuan kecepatan mesin"
                  value={s.speedUnit}
                  onChange={(speedUnit) => set({ speedUnit })}
                  options={[
                    [1, 'mm/s'],
                    [10, 'cm/s'],
                  ]}
                />
              </div>
            )}
            <p className="hint">
              {!s.controlOn
                ? 'Kecepatan dan tekanan mengikuti panel mesin.'
                : s.language === 'dmpl'
                  ? 'Hanya berlaku untuk HPGL. Sekarang mesin mengikuti panel.'
                  : 'Belum terbukti didukung mesin ini. Mulai dari tekanan rendah, lalu cek dengan tes huruf F.'}
            </p>
          </section>

          <section>
            <Calibration settings={s} onSettings={set} />
          </section>

          <section>
            <details>
              <summary>Pengaturan mesin</summary>
              <fieldset disabled={connected}>
                <div className="grid">
                  <SelectField
                    label="Koneksi"
                    value={s.link}
                    onChange={(link) => set({ link })}
                    options={[
                      ['usb', 'USB langsung'],
                      ['serial', 'Port serial'],
                      ['simulator', 'Simulasi (tanpa mesin)'],
                    ]}
                  />
                  <SelectField
                    label="Bahasa perintah"
                    value={s.language}
                    onChange={(language) => set({ language })}
                    options={[
                      ['hpgl', 'HPGL'],
                      ['dmpl', 'DMPL (cadangan)'],
                    ]}
                  />
                  <SelectField
                    label="Baud rate"
                    value={s.baudRate}
                    onChange={(baudRate) => set({ baudRate })}
                    options={[9600, 19200, 38400, 57600, 115200].map((b) => [b, String(b)] as const)}
                  />
                  <SelectField
                    label="Flow control"
                    value={s.flowControl}
                    onChange={(flowControl) => set({ flowControl })}
                    options={[
                      ['hardware', 'Hardware (RTS/CTS)'],
                      ['none', 'Tidak ada'],
                    ]}
                  />
                  <SelectField
                    label="Arah gulungan"
                    value={s.feedAxis}
                    onChange={(feedAxis) => set({ feedAxis })}
                    options={[
                      ['x', 'Sumbu X (terbukti)'],
                      ['y', 'Sumbu Y (belum dites)'],
                    ]}
                  />
                  <div className="field">
                    <label htmlFor="init">Perintah awal</label>
                    <input
                      id="init"
                      type="text"
                      value={s.init}
                      onChange={(e) => set({ init: e.target.value })}
                    />
                  </div>
                </div>
                <CheckField checked={s.serialSignal} onChange={(serialSignal) => set({ serialSignal })}>
                  USB: kirim sinyal aktivasi serial saat terhubung
                </CheckField>
                {connected && <p className="hint">Putuskan mesin untuk mengubah pengaturan di atas.</p>}
              </fieldset>
              <div className="grid">
                <NumberField
                  label="Batas data di mesin"
                  unit="byte"
                  value={s.maxAhead}
                  min={128}
                  max={65536}
                  step={128}
                  onChange={(maxAhead) => set({ maxAhead })}
                />
                <NumberField
                  label="Unit per mm, sumbu X"
                  value={s.unitX}
                  min={1}
                  max={1000}
                  step={0.01}
                  onChange={(unitX) => set({ unitX })}
                />
                <NumberField
                  label="Unit per mm, sumbu Y"
                  value={s.unitY}
                  min={1}
                  max={1000}
                  step={0.01}
                  onChange={(unitY) => set({ unitY })}
                />
              </div>
              <p className="hint">
                Unit per mm menentukan ukuran hasil potong. Pakai kalibrasi di atas untuk menghitungnya.
              </p>
              <CheckField checked={s.pacing} onChange={(pacing) => set({ pacing })}>
                Kirim bertahap mengikuti kecepatan mesin
              </CheckField>
              <CheckField checked={s.frontView} onChange={(frontView) => set({ frontView })}>
                Tampilkan seperti dilihat dari depan mesin
              </CheckField>
            </details>
          </section>
        </>
      )}
    </>
  );
}

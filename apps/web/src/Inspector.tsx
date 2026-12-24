import type { Rotation } from '@jinka/core';
import { CheckField, LengthField, NumberField, SelectField } from './fields';
import { Info } from './Info';
import { type Change, type Placement, RULER_END_MM, RULER_ZERO_MM, type Settings } from './settings';

interface InspectorProps {
  settings: Settings;
  onSettings: Change<Settings>;
  placement: Placement;
  onPlacement: Change<Placement>;
  /** Width divided by height; 0 when nothing is open or the design is a single straight line. */
  ratio: number;
  hasDesign: boolean;
  connected: boolean;
}

const ROTATIONS: Rotation[] = [0, 90, 180, 270];
const round1 = (n: number) => Math.max(0.1, Math.round(n * 10) / 10);

export function Inspector(props: InspectorProps) {
  const {
    settings: s,
    onSettings: set,
    placement: p,
    onPlacement: place,
    ratio,
    hasDesign,
    connected,
  } = props;
  return (
    <>
      <section>
        <div className="heading">
          <h2>Ukuran</h2>
          <Info topic="Ukuran">
            <p>Lebar dan tinggi berlaku sebelum desain diputar. Perbandingannya terkunci.</p>
            <p>
              Cermin membalik desain kiri-kanan. Nyalakan untuk polyflex, karena dipotong dari sisi belakang.
            </p>
          </Info>
          <SelectField
            label="Satuan"
            value={s.displayUnit}
            onChange={(displayUnit) => set({ displayUnit })}
            options={[
              ['cm', 'cm'],
              ['mm', 'mm'],
            ]}
          />
        </div>
        <div className="grid">
          <LengthField
            unit={s.displayUnit}
            label="Lebar"
            value={p.width}
            min={0.1}
            max={5000}
            disabled={!hasDesign}
            onChange={(width) => place(ratio ? { width, height: round1(width / ratio) } : { width })}
          />
          <LengthField
            unit={s.displayUnit}
            label="Tinggi"
            value={p.height}
            min={0.1}
            max={5000}
            disabled={!hasDesign}
            onChange={(height) => place(ratio ? { height, width: round1(height * ratio) } : { height })}
          />
        </div>
        <fieldset className="segments">
          <legend>Putar</legend>
          {ROTATIONS.map((rotate) => (
            <label key={rotate}>
              <input
                type="radio"
                name="rotate"
                checked={p.rotate === rotate}
                onChange={() => place({ rotate })}
              />
              <span>{rotate}°</span>
            </label>
          ))}
        </fieldset>
        <CheckField checked={p.mirror} onChange={(mirror) => place({ mirror })}>
          Cermin (wajib untuk polyflex)
        </CheckField>
      </section>

      <section>
        <div className="heading">
          <h2>Bahan</h2>
          <Info topic="Bahan">
            <p>
              Tepi kanan bahan dihitung dari awal potong. Geser pisau ke pojok kanan depan bahan, lalu klik
              “Mulai potong dari sini”.
            </p>
            <p>
              Origin di penggaris mesin tetap 9,5 cm, kecuali Origin ditekan saat pisau tidak di ujung kanan.
              Isi angka penggaris di posisi pisau itu.
            </p>
            <p>
              Taruh penjepit di atas bahan, tetapi jangan di sekitar angka 37 cm. Di sana tidak ada roller.
            </p>
            <p>Untuk lembaran, sisakan beberapa cm di ujung. Bahan bisa lepas dari penjepit sebelum habis.</p>
          </Info>
        </div>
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
      </section>

      <section>
        <div className="heading">
          <h2>Susunan</h2>
          <Info topic="Susunan">
            <p>Salinan disusun dari kanan ke kiri, lalu pindah baris kalau lebar bahan tidak cukup.</p>
          </Info>
        </div>
        <div className="grid">
          <NumberField
            label="Jumlah"
            unit="buah"
            value={p.copies}
            min={1}
            max={500}
            onChange={(copies) => place({ copies: Math.floor(copies) })}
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
      </section>

      <section>
        <div className="heading">
          <h2>Pisau</h2>
          <Info topic="Pisau">
            <p>
              Offset adalah jarak ujung pisau dari porosnya. Kalau sudut hasil potong membulat atau berekor,
              sesuaikan angka ini.
            </p>
            <p>Overcut melebihkan potongan melewati titik awal, supaya bentuk benar-benar menutup.</p>
            <p>Untuk pulpen, isi keduanya 0.</p>
          </Info>
        </div>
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
                <input id="init" type="text" value={s.init} onChange={(e) => set({ init: e.target.value })} />
              </div>
            </div>
            <CheckField checked={s.serialSignal} onChange={(serialSignal) => set({ serialSignal })}>
              USB: kirim sinyal aktivasi serial saat terhubung
            </CheckField>
            {connected && <p className="hint">Putuskan mesin untuk mengubah pengaturan di atas.</p>}
          </fieldset>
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
            Isi kecepatan sama dengan panel mesin. Jika hasil terukur meleset: unit baru = unit lama × ukuran
            seharusnya ÷ ukuran terukur.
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
  );
}

import { useEffect, useRef } from 'react';
import { CheckField, NumberField } from './fields';
import { canReadLocalFonts, type FontChoice, readLocalFonts, readUploadedFont } from './fonts';
import { Info } from './Info';
import type { Design, TextSpec } from './useDesign';

interface TextPanelProps {
  id: number;
  spec: TextSpec;
  design: Design;
  onError: (e: unknown) => void;
}

const GROUPS: FontChoice['group'][] = ['Bawaan', 'Unggahan', 'Di komputer ini'];
const ALIGN = [
  ['left', 'Kiri'],
  ['center', 'Tengah'],
  ['right', 'Kanan'],
] as const;

export function TextPanel({ id, spec, design, onError }: TextPanelProps) {
  const { fonts, addFonts, isNew } = design;
  const change = (to: Partial<TextSpec>) => design.changeText(id, to);
  const text = useRef<HTMLTextAreaElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const hasLocal = fonts.some((f) => f.group === 'Di komputer ini');
  const isMultiLine = spec.text.includes('\n');

  useEffect(() => {
    if (isNew) text.current?.select();
  }, [isNew]);

  async function openFont(file: File | undefined) {
    if (!file) return;
    try {
      const font = await readUploadedFont(file);
      addFonts([font]);
      change({ fontId: font.id });
    } catch (e) {
      onError(e);
    }
  }

  return (
    <section>
      <div className="heading">
        <h2>Teks</h2>
        <Info topic="Teks">
          <p>Tekan Enter untuk baris baru. Ukuran huruf diatur lewat Tinggi atau Lebar di bawah.</p>
          <p>
            Gabungkan huruf untuk font sambung, supaya pisau tidak memotong di pertemuan huruf dan nama
            terkelupas utuh. Matikan kalau tiap huruf ingin terpisah.
          </p>
          <p>
            Font sendiri harus berupa file TTF atau OTF. Font unggahan perlu dibuka lagi setelah halaman
            dimuat ulang.
          </p>
        </Info>
      </div>
      <div className="field">
        <label htmlFor="text">Teks</label>
        <textarea
          id="text"
          ref={text}
          rows={Math.min(5, spec.text.split('\n').length + 1)}
          value={spec.text}
          onChange={(e) => change({ text: e.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor="font">Font</label>
        <select id="font" value={spec.fontId} onChange={(e) => change({ fontId: e.target.value })}>
          {GROUPS.map((group) => {
            const members = fonts.filter((f) => f.group === group);
            return (
              members.length > 0 && (
                <optgroup key={group} label={group}>
                  {members.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </optgroup>
              )
            );
          })}
        </select>
      </div>
      <div className="pair">
        <button type="button" onClick={() => upload.current?.click()}>
          Unggah font
        </button>
        {canReadLocalFonts() && !hasLocal && (
          <button type="button" onClick={() => readLocalFonts().then(addFonts, onError)}>
            Font komputer
          </button>
        )}
        <input
          ref={upload}
          data-testid="font-file"
          type="file"
          accept=".ttf,.otf"
          hidden
          onChange={(e) => {
            openFont(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      <CheckField checked={spec.weld} onChange={(weld) => change({ weld })}>
        Gabungkan huruf yang bersentuhan
      </CheckField>
      <div className="grid">
        <NumberField
          label="Jarak huruf"
          unit="%"
          value={Math.round(spec.letterSpacing * 100)}
          min={-50}
          max={200}
          onChange={(percent) => change({ letterSpacing: percent / 100 })}
        />
        {isMultiLine && (
          <NumberField
            label="Jarak baris"
            unit="%"
            value={Math.round(spec.lineHeight * 100)}
            min={20}
            max={500}
            step={5}
            onChange={(percent) => change({ lineHeight: percent / 100 })}
          />
        )}
      </div>
      {isMultiLine && (
        <fieldset className="segments three">
          <legend>Rata</legend>
          {ALIGN.map(([align, name]) => (
            <label key={align}>
              <input
                type="radio"
                name="align"
                checked={spec.align === align}
                onChange={() => change({ align })}
              />
              <span>{name}</span>
            </label>
          ))}
        </fieldset>
      )}
    </section>
  );
}

import { type ReactNode, useId, useState } from 'react';
import { t } from './i18n';
import type { LengthUnit } from './settings';
import { format, mmPer } from './text';

interface NumberFieldProps {
  label: string;
  unit?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

/** Passes on valid values only. An unusable entry is marked and goes back to the last valid value on blur. */
export function NumberField({
  label,
  unit,
  value,
  min,
  max,
  step = 1,
  disabled,
  onChange,
}: NumberFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  // Undo can change the value while the field is in use. What was typed must not hide that.
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    if (draft !== null && Number(draft) !== value) setDraft(null);
  }
  const isValid = (text: string) => text.trim() !== '' && Number(text) >= min && Number(text) <= max;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          title={t('Klik panah, atau tekan tombol ↑ ↓, untuk mengubah {step}', {
            step: `${format(step, 2)} ${unit ?? ''}`.trim(),
          })}
          disabled={disabled}
          value={draft ?? value}
          aria-invalid={draft !== null && !isValid(draft)}
          onChange={(e) => {
            setDraft(e.target.value);
            if (isValid(e.target.value)) onChange(Number(e.target.value));
          }}
          onBlur={() => setDraft(null)}
        />
        {unit && <span className="unit">{unit}</span>}
      </div>
    </div>
  );
}

const round = (n: number) => Math.round(n * 1e4) / 1e4;

/** A length in the user's unit. Values and limits stay in mm, like every length in the app. */
export function LengthField(props: Omit<NumberFieldProps, 'unit' | 'step'> & { unit: LengthUnit }) {
  const { unit, value, min, max, onChange } = props;
  const scale = mmPer(unit);
  return (
    <NumberField
      {...props}
      step={1 / scale}
      value={round(value / scale)}
      min={min / scale}
      max={max / scale}
      onChange={(shown) => onChange(round(shown * scale))}
    />
  );
}

interface SelectFieldProps<T extends string | number> {
  label: string;
  value: T;
  /** Options with a group are listed below its name. */
  options: readonly (readonly [value: T, text: string, group?: string])[];
  onChange: (value: T) => void;
}

export function SelectField<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: SelectFieldProps<T>) {
  const id = useId();
  const optionsIn = (group?: string) =>
    options
      .filter(([, , g]) => g === group)
      .map(([v, text]) => (
        <option key={v} value={v}>
          {text}
        </option>
      ));
  const groups = [...new Set(options.flatMap(([, , group]) => group ?? []))];
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(options.find(([v]) => String(v) === e.target.value)![0])}
      >
        {optionsIn()}
        {groups.map((group) => (
          <optgroup key={group} label={group}>
            {optionsIn(group)}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

interface CheckFieldProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}

export function CheckField({ checked, onChange, children }: CheckFieldProps) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

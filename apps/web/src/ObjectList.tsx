import { bounds, simplify, unitsOf } from '@jinka/core';
import {
  Circle,
  Copy,
  Eye,
  EyeOff,
  Group,
  ImagePlus,
  RectangleHorizontal,
  Shapes,
  Square,
  Trash2,
  Type,
} from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { type MouseEvent, memo } from 'react';
import { SelectField } from './fields';
import { IconButton, shortcut } from './IconButton';
import { Info } from './Info';
import { type Language, t } from './i18n';
import type { LengthUnit } from './settings';
import { type Design, type DesignObject, nameOf, type Shape, unitOf } from './useDesign';

interface ObjectListProps {
  design: Design;
  unit: LengthUnit;
  onUnit: (unit: LengthUnit) => void;
  language: Language;
  onLanguage: (language: Language) => void;
  busy: boolean;
  onAddImage: () => void;
  onAddText: () => void;
  onAddShape: (kind: Shape['kind'], radius: number) => void;
  onSelect: (ids: number[]) => void;
  onDuplicate: (from: DesignObject[]) => void;
  onHide: (id: number) => void;
}

/** The cut lines, small. Detail that cannot be seen is left out. */
const Thumbnail = memo(function Thumbnail({ paths }: Pick<DesignObject, 'paths'>) {
  if (!paths.length) return <span className="thumbnail" aria-hidden="true" />;
  const { x, y, w, h } = bounds(paths);
  const size = Math.max(w, h, 0.1);
  const d = paths.map((p) => `M${simplify(p.pts, size / 80).join('L')}${p.closed ? 'Z' : ''}`).join('');
  return (
    <svg
      className="thumbnail"
      aria-hidden="true"
      viewBox={`${x - (size - w) / 2} ${y - (size - h) / 2} ${size} ${size}`}
    >
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
});

const typeOf = (o: DesignObject) =>
  o.text ? t('Teks') : o.image ? t('Gambar') : o.shape ? t('Bentuk') : 'SVG';

const SHAPES = [
  ['Kotak', Square, 'box', 0],
  ['Kotak sudut bulat', RectangleHorizontal, 'box', 5],
  ['Lingkaran', Circle, 'ellipse', 0],
] as const;

export function ObjectList({
  design,
  unit,
  onUnit,
  language,
  onLanguage,
  busy,
  onAddImage,
  onAddText,
  onAddShape,
  onSelect,
  onDuplicate,
  onHide,
}: ObjectListProps) {
  const { objects, chosen, remove, show } = design;
  const chosenIds = chosen.map((o) => o.id);
  /** With Shift or Cmd it is added, or taken away again. */
  function pick(e: MouseEvent, ids: number[]) {
    if (!(e.shiftKey || e.metaKey || e.ctrlKey)) return onSelect(ids);
    const rest = chosenIds.filter((id) => !ids.includes(id));
    onSelect(rest.length === chosenIds.length ? [...chosenIds, ...ids] : rest.length ? rest : ids);
  }
  const row = (o: DesignObject) => {
    const isChosen = chosenIds.includes(o.id);
    return (
      <li key={o.id} data-selected={isChosen} data-hidden={o.hidden === true}>
        <button
          type="button"
          aria-pressed={isChosen}
          onClick={(e) => pick(e, e.shiftKey || e.metaKey || e.ctrlKey ? unitOf(objects, o) : [o.id])}
        >
          <Thumbnail paths={o.paths} />
          <span className="name">{nameOf(o)}</span>
          <span className="type" aria-hidden="true">
            {typeOf(o)}
          </span>
        </button>
        <IconButton
          icon={o.hidden ? EyeOff : Eye}
          label={
            o.hidden
              ? t('Tampilkan {name}', { name: nameOf(o) })
              : t('Sembunyikan {name}', { name: nameOf(o) })
          }
          onClick={() => (o.hidden ? show(o.id) : onHide(o.id))}
        />
        <IconButton
          icon={Copy}
          label={t('Duplikat {name}', { name: nameOf(o) })}
          shortcut={shortcut('D')}
          onClick={() => onDuplicate([o])}
        />
        <IconButton
          icon={Trash2}
          label={t('Hapus {name}', { name: nameOf(o) })}
          shortcut="Delete"
          onClick={() => remove([o.id])}
        />
      </li>
    );
  };
  return (
    <nav className="layers" aria-label={t('Isi desain')} inert={busy}>
      <div className="add">
        <button type="button" disabled={busy} onClick={onAddImage}>
          <ImagePlus size={20} aria-hidden="true" />
          {t('Tambah gambar')}
        </button>
        <button type="button" disabled={busy} onClick={onAddText}>
          <Type size={20} aria-hidden="true" />
          {t('Tambah teks')}
        </button>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button type="button" disabled={busy}>
              <Shapes size={20} aria-hidden="true" />
              {t('Tambah bentuk')}
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="menu" sideOffset={6} align="start">
              {SHAPES.map(([name, Icon, kind, radius]) => (
                <DropdownMenu.Item key={name} onSelect={() => onAddShape(kind, radius)}>
                  <Icon size={18} aria-hidden="true" />
                  {t(name)}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      <div className="heading">
        <h2 id="objects">{t('Objek')}</h2>
        <Info topic={t('Objek')}>
          <p>
            {t(
              'Semua objek dipotong sekaligus. Pilih lewat daftar ini, atau klik dan geser langsung di pratinjau.',
            )}
          </p>
          <p>
            {t(
              'Di tampilan Bahan, tarik sudut untuk mengubah ukuran dan klik tombol bulat untuk memutar 90°.',
            )}
          </p>
          <p>
            {t(
              'Objek menempel ke tepi dan tengah bahan atau objek lain. Tahan Alt (Option) untuk menggeser bebas.',
            )}
          </p>
          <p>
            {t('Shift + klik memilih beberapa objek. {all} memilih semuanya, {group} menjadikannya grup.', {
              all: shortcut('A'),
              group: shortcut('G'),
            })}
          </p>
          <p>
            {t(
              'Ikon mata menyembunyikan objek, misalnya yang sudah dipotong dari lembar ini. Objek itu tidak dicetak dan tidak dipotong. Bayangannya tetap terlihat, supaya tempatnya tidak terpakai lagi.',
            )}
          </p>
          <p>
            {t(
              'Tombol panah menggeser objek terpilih 1 mm, dengan Shift 10 mm. {copy} menduplikat, Delete menghapus.',
              { copy: shortcut('D') },
            )}
          </p>
          <p>
            {t(
              'Jangan sampai garis dua objek bersilangan. Pisau memotong keduanya, dan stiker terpotong di persilangan itu.',
            )}
          </p>
        </Info>
      </div>
      {!objects.length && (
        <p className="hint">{t('Gambar, teks, dan bentuk yang kamu tambahkan muncul di sini.')}</p>
      )}
      <ul className="objects" aria-labelledby="objects">
        {unitsOf(objects).map((unit) =>
          unit.length === 1 ? (
            row(unit[0]!)
          ) : (
            <li key={`group ${unit[0]!.group}`} className="bundle">
              <button
                type="button"
                aria-pressed={unit.every((o) => chosenIds.includes(o.id))}
                onClick={(e) =>
                  pick(
                    e,
                    unit.map((o) => o.id),
                  )
                }
              >
                <Group size={15} aria-hidden="true" />
                {t('Grup {n} objek', { n: unit.length })}
              </button>
              <ul className="objects">{unit.map(row)}</ul>
            </li>
          ),
        )}
      </ul>
      <div className="units">
        <SelectField
          label={t('Satuan')}
          value={unit}
          onChange={onUnit}
          options={[
            ['cm', 'cm'],
            ['mm', 'mm'],
          ]}
        />
        <SelectField
          label={t('Bahasa (Language)')}
          value={language}
          onChange={onLanguage}
          options={[
            ['id', 'Indonesia'],
            ['en', 'English'],
          ]}
        />
      </div>
    </nav>
  );
}

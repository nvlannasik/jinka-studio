import { bounds, simplify } from '@jinka/core';
import { Copy, ImagePlus, Trash2, Type } from 'lucide-react';
import { memo } from 'react';
import { SelectField } from './fields';
import { IconButton, shortcut } from './IconButton';
import { Info } from './Info';
import type { LengthUnit } from './settings';
import { type Design, type DesignObject, nameOf } from './useDesign';

interface ObjectListProps {
  design: Design;
  unit: LengthUnit;
  onUnit: (unit: LengthUnit) => void;
  busy: boolean;
  onAddImage: () => void;
  onAddText: () => void;
  onSelect: (id: number) => void;
  onDuplicate: (object: DesignObject) => void;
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

const typeOf = (o: DesignObject) => (o.text ? 'Teks' : o.image ? 'Gambar' : 'SVG');

export function ObjectList({
  design,
  unit,
  onUnit,
  busy,
  onAddImage,
  onAddText,
  onSelect,
  onDuplicate,
}: ObjectListProps) {
  const { objects, selected, remove } = design;
  return (
    <nav className="layers" aria-label="Isi desain">
      <div className="add">
        <button type="button" disabled={busy} onClick={onAddImage}>
          <ImagePlus size={20} aria-hidden="true" />
          Tambah gambar
        </button>
        <button type="button" disabled={busy} onClick={onAddText}>
          <Type size={20} aria-hidden="true" />
          Tambah teks
        </button>
      </div>
      <div className="heading">
        <h2 id="objects">Objek</h2>
        <Info topic="Objek">
          <p>
            Semua objek dipotong sekaligus. Pilih lewat daftar ini, atau klik dan geser langsung di pratinjau.
          </p>
          <p>Di tampilan Bahan, tarik sudut untuk mengubah ukuran dan klik tombol bulat untuk memutar 90°.</p>
          <p>
            Objek menempel ke tepi dan tengah bahan atau objek lain. Tahan Alt (Option) untuk menggeser bebas.
          </p>
          <p>
            Tombol panah menggeser objek terpilih 1 mm, dengan Shift 10 mm. {shortcut('D')} menduplikat,
            Delete menghapus.
          </p>
          <p>
            Jangan sampai garis dua objek bersilangan. Pisau memotong keduanya, dan stiker terpotong di
            persilangan itu.
          </p>
        </Info>
      </div>
      {!objects.length && <p className="hint">Gambar dan teks yang kamu tambahkan muncul di sini.</p>}
      <ul className="objects" aria-labelledby="objects">
        {objects.map((o) => (
          <li key={o.id} data-selected={o === selected}>
            <button type="button" aria-pressed={o === selected} onClick={() => onSelect(o.id)}>
              <Thumbnail paths={o.paths} />
              <span className="name">{nameOf(o)}</span>
              <span className="type" aria-hidden="true">
                {typeOf(o)}
              </span>
            </button>
            <IconButton
              icon={Copy}
              label={`Duplikat ${nameOf(o)}`}
              shortcut={shortcut('D')}
              onClick={() => onDuplicate(o)}
            />
            <IconButton
              icon={Trash2}
              label={`Hapus ${nameOf(o)}`}
              shortcut="Delete"
              onClick={() => remove(o.id)}
            />
          </li>
        ))}
      </ul>
      <div className="units">
        <SelectField
          label="Satuan"
          value={unit}
          onChange={onUnit}
          options={[
            ['cm', 'cm'],
            ['mm', 'mm'],
          ]}
        />
      </div>
    </nav>
  );
}

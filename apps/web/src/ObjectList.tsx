import { Info } from './Info';
import { type Design, nameOf } from './useDesign';

export function ObjectList({ design }: { design: Design }) {
  const { objects, selected, select, remove } = design;
  return (
    <section>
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
            Jangan sampai garis dua objek bersilangan. Pisau memotong keduanya, dan stiker terpotong di
            persilangan itu.
          </p>
        </Info>
      </div>
      <ul className="objects" aria-labelledby="objects">
        {objects.map((o) => (
          <li key={o.id}>
            <button type="button" aria-pressed={o === selected} onClick={() => select(o.id)}>
              {nameOf(o)}
            </button>
            <button type="button" aria-label={`Hapus ${nameOf(o)}`} onClick={() => remove(o.id)}>
              Hapus
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

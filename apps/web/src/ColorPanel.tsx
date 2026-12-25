import { BringToFront, SendToBack, X } from 'lucide-react';
import { useId } from 'react';
import { hasBacking } from './colors';
import { CheckField } from './fields';
import { IconButton } from './IconButton';
import { Info } from './Info';
import { isPicture } from './pictures';
import type { Design } from './useDesign';

interface ColorFieldProps {
  label: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}

/** What the picker opens with. Nobody picks exactly this gray, and picking the same color again changes nothing. */
const NO_COLOR = '#7f8081';

function ColorField({ label, value, onChange }: ColorFieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="color" data-empty={!value}>
        <input id={id} type="color" value={value ?? NO_COLOR} onChange={(e) => onChange(e.target.value)} />
        <span>{value ?? 'Tanpa warna'}</span>
        {value && (
          <IconButton icon={X} label={`Hapus ${label.toLowerCase()}`} onClick={() => onChange(undefined)} />
        )}
      </div>
    </div>
  );
}

/** How the chosen objects are printed. */
export function ColorPanel({ design }: { design: Design }) {
  const { chosen, objects, paint } = design;
  const colored = chosen.filter((o) => !isPicture(o));
  const backed = chosen.filter(hasBacking);
  const svgs = chosen.filter((o) => o.svg);
  /** Only when all agree. */
  const common = <T,>(values: T[]) => (values.every((v) => v === values[0]) ? values[0] : undefined);
  return (
    <section>
      <div className="heading">
        <h2>Warna dan cetak</h2>
        <Info topic="Warna dan cetak">
          <p>Warna ini hanya untuk printer. Tanpa warna, objek hanya dipotong dan tidak dicetak.</p>
          <p>
            “Hanya dicetak” cocok untuk tulisan di dalam label: tulisannya dicetak, dan pisau hanya memotong
            tepi label.
          </p>
          <p>Warna asli SVG mencetak SVG seperti di berkasnya, termasuk gradasi.</p>
          <p>Objek yang ada di depan menutupi yang di belakangnya.</p>
        </Info>
      </div>
      {svgs.length > 0 && (
        <CheckField checked={svgs.every((o) => o.svg!.isColored)} onChange={design.showSvgColors}>
          Warna asli SVG
        </CheckField>
      )}
      {colored.length + backed.length > 0 && (
        <div className="grid">
          {colored.length > 0 && (
            <ColorField
              label={colored.some(hasBacking) ? 'Warna huruf' : 'Warna'}
              value={common(colored.map((o) => o.fill))}
              onChange={(fill) => paint({ fill })}
            />
          )}
          {backed.length > 0 && (
            <ColorField
              label="Warna alas"
              value={common(backed.map((o) => o.backing))}
              onChange={(backing) => paint({ backing })}
            />
          )}
        </div>
      )}
      <CheckField
        checked={chosen.every((o) => o.printOnly)}
        onChange={(printOnly) => paint({ printOnly: printOnly || undefined })}
      >
        Hanya dicetak, tidak dipotong
      </CheckField>
      {objects.length > chosen.length && (
        <div className="pair">
          <button type="button" onClick={() => design.stack('front')}>
            <BringToFront size={17} aria-hidden="true" />
            Ke depan
          </button>
          <button type="button" onClick={() => design.stack('back')}>
            <SendToBack size={17} aria-hidden="true" />
            Ke belakang
          </button>
        </div>
      )}
    </section>
  );
}

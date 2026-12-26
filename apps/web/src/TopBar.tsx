import {
  ArrowUpCircle,
  Box,
  FilePlus2,
  FolderOpen,
  Moon,
  Redo2,
  Save,
  SquareDashed,
  Sun,
  Undo2,
  Unplug,
  Usb,
} from 'lucide-react';
import { IconButton, shortcut } from './IconButton';
import { t } from './i18n';

export type View = 'material' | 'machine';
const VIEWS = [
  ['material', 'Bahan', SquareDashed],
  ['machine', 'Mesin 3D', Box],
] as const;

interface TopBarProps {
  view: View;
  onView: (view: View) => void;
  isEmpty: boolean;
  busy: boolean;
  connected: boolean;
  isSimulator: boolean;
  isDark: boolean;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  /** Absent when there is nothing to undo or redo. */
  onUndo: (() => void) | undefined;
  onRedo: (() => void) | undefined;
  onTheme: () => void;
  onConnect: () => void;
  /** Absent when this is the newest version. */
  onUpdate: (() => void) | undefined;
}

const nothing = () => {};

export function TopBar(p: TopBarProps) {
  return (
    <header>
      <div className="start">
        <h1>
          <img src="/icon.svg" alt="" width="28" height="28" />
          Jinka Studio
        </h1>
        <div className="tools">
          <button type="button" className="quiet" disabled={p.busy || p.isEmpty} onClick={p.onNew}>
            <FilePlus2 size={17} aria-hidden="true" />
            {t('Baru')}
          </button>
          <button type="button" className="quiet" disabled={p.busy} onClick={p.onOpen}>
            <FolderOpen size={17} aria-hidden="true" />
            {t('Buka')}
          </button>
          <button type="button" className="quiet" disabled={p.isEmpty} onClick={p.onSave}>
            <Save size={17} aria-hidden="true" />
            {t('Simpan')}
          </button>
          <span className="divider" />
          <IconButton
            icon={Undo2}
            label={t('Urungkan')}
            shortcut={shortcut('Z')}
            disabled={!p.onUndo}
            onClick={p.onUndo ?? nothing}
          />
          <IconButton
            icon={Redo2}
            label={t('Ulangi')}
            shortcut={shortcut('Y')}
            disabled={!p.onRedo}
            onClick={p.onRedo ?? nothing}
          />
        </div>
      </div>
      <fieldset className="segments views">
        <legend className="hidden">{t('Tampilan')}</legend>
        {VIEWS.map(([id, name, Icon]) => (
          <label key={id}>
            <input type="radio" name="view" checked={p.view === id} onChange={() => p.onView(id)} />
            <span>
              <Icon size={16} aria-hidden="true" />
              {t(name)}
            </span>
          </label>
        ))}
      </fieldset>
      <div className="tools end">
        {p.onUpdate && <IconButton icon={ArrowUpCircle} label={t('Versi baru siap')} onClick={p.onUpdate} />}
        <IconButton
          icon={p.isDark ? Sun : Moon}
          label={p.isDark ? t('Tema terang') : t('Tema gelap')}
          onClick={p.onTheme}
        />
        <span className="connection" data-on={p.connected}>
          {!p.connected ? t('Belum terhubung') : p.isSimulator ? t('Simulasi') : t('Mesin terhubung')}
        </span>
        <button type="button" className={p.connected ? '' : 'strong'} disabled={p.busy} onClick={p.onConnect}>
          {p.connected ? <Unplug size={17} aria-hidden="true" /> : <Usb size={17} aria-hidden="true" />}
          {p.connected ? t('Putuskan') : t('Hubungkan mesin')}
        </button>
      </div>
    </header>
  );
}

import type { LucideIcon } from 'lucide-react';
import { Tooltip } from 'radix-ui';

interface IconButtonProps {
  icon: LucideIcon;
  label: string;
  /** Shown behind the label in the tooltip. */
  shortcut?: string;
  disabled?: boolean;
  onClick: () => void;
}

const isMac = /Mac/.test(navigator.userAgent);
/** As the keyboard of this computer shows it. */
export const shortcut = (key: string) => (isMac ? `⌘${key}` : `Ctrl ${key}`);

/** A button without text. Its name is read out, and shown on hover. */
export function IconButton({ icon: Icon, label, shortcut, disabled, onClick }: IconButtonProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button type="button" className="icon" aria-label={label} disabled={disabled} onClick={onClick}>
          <Icon size={18} aria-hidden="true" />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tooltip" sideOffset={6}>
          {label}
          {shortcut && <kbd>{shortcut}</kbd>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

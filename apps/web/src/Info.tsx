import { type ReactNode, useId, useState } from 'react';

/** A small "i" button that opens and closes the help text of its section. */
export function Info({ topic, children }: { topic: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        className="info"
        aria-label={`Info ${topic}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        i
      </button>
      <div id={id} className="hint" hidden={!open}>
        {children}
      </div>
    </>
  );
}

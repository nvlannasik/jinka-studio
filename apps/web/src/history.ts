/** Undo and redo over values that are never changed in place. */
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  /** What the last step changed, and when. */
  key?: string;
  at: number;
}

const MAX_STEPS = 100;
/** Changes of the same thing within this time are one step, such as typing a word or dragging an object. */
const PAUSE_MS = 1000;

export const start = <T>(present: T): History<T> => ({ past: [], present, future: [], at: 0 });

export function commit<T>(h: History<T>, next: T, key: string | undefined, now: number): History<T> {
  if (next === h.present) return h;
  const isSameStep = key !== undefined && key === h.key && now - h.at < PAUSE_MS;
  const past = isSameStep ? h.past : [...h.past, h.present].slice(-MAX_STEPS);
  return { past, present: next, future: [], key, at: now };
}

/** For results that arrive late: changes every step, without adding one. */
export const amend = <T>(h: History<T>, update: (value: T) => T): History<T> => ({
  ...h,
  past: h.past.map(update),
  present: update(h.present),
  future: h.future.map(update),
});

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past.at(-1)!, future: [h.present, ...h.future], at: 0 };
}

export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0]!, future: h.future.slice(1), at: 0 };
}

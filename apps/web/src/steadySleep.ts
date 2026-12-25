let worker: Worker | undefined;
let count = 0;
const waiting = new Map<number, () => void>();

/**
 * Browsers slow the timers of a hidden page down to one per minute, which would leave the blade waiting in the material.
 * Not those of a worker. The normal timer is there in case the worker cannot start.
 */
export function steadySleep(ms: number): Promise<void> {
  if (!worker) {
    worker = new Worker(new URL('./timer.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<number>) => waiting.get(data)?.();
  }
  const id = ++count;
  return new Promise((resolve) => {
    const wake = () => {
      clearTimeout(timer);
      waiting.delete(id);
      resolve();
    };
    const timer = setTimeout(wake, ms);
    waiting.set(id, wake);
    worker!.postMessage([id, ms]);
  });
}

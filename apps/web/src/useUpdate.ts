import { useEffect, useState } from 'react';

/** Keeps a copy of the app in the browser. True when a newer copy is ready, which starts after all windows close. */
export function useUpdate(): boolean {
  const [isReady, setIsReady] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD || !navigator.serviceWorker) return;
    const register = async () => {
      const registration = await navigator.serviceWorker.register('/sw.js');
      // The very first copy is not an update.
      const check = () => setIsReady(Boolean(registration.waiting && registration.active));
      check();
      registration.addEventListener('updatefound', () => {
        registration.installing?.addEventListener('statechange', check);
      });
      // Asks the browser not to clear the design when the disk is full.
      await navigator.storage?.persist?.();
    };
    // Without a copy, for example in private mode, the app works as long as its server runs.
    register().catch(() => {});
  }, []);
  return isReady;
}

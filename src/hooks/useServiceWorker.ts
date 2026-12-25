import { useEffect, useState } from 'react';

export type OfflineStatus = 'checking' | 'ready' | 'online-only' | 'offline';

/**
 * Registers the local offline-first service worker in production builds so the
 * app continues working seamlessly without an internet connection after load.
 */
export function useServiceWorker(): OfflineStatus {
  const [status, setStatus] = useState<OfflineStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'checking'
  );

  useEffect(() => {
    const updateOnline = () => {
      if (!navigator.onLine) {
        setStatus('offline');
      } else {
        setStatus((prev) => (prev === 'offline' ? 'ready' : prev));
      }
    };

    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);

    if (!('serviceWorker' in navigator) || !import.meta.env.PROD) {
      setStatus(navigator.onLine ? 'online-only' : 'offline');
      return () => {
        window.removeEventListener('online', updateOnline);
        window.removeEventListener('offline', updateOnline);
      };
    }

    let cancelled = false;
    const onControllerChange = () => {
      if (!cancelled && navigator.onLine) setStatus('ready');
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    navigator.serviceWorker.ready
      .then(() => {
        if (!cancelled) setStatus(navigator.onLine ? 'ready' : 'offline');
      })
      .catch(() => {});

    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then((reg) => {
        if (cancelled) return;
        if (reg.active) {
          setStatus(navigator.onLine ? 'ready' : 'offline');
        }
        const worker = reg.installing || reg.waiting;
        if (worker) {
          worker.addEventListener('statechange', () => {
            if (cancelled) return;
            if (worker.state === 'activated' || worker.state === 'installed') {
              setStatus(navigator.onLine ? 'ready' : 'offline');
            }
          });
        }
      })
      .catch(() => {
        if (!cancelled) setStatus('online-only');
      });

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  return status;
}

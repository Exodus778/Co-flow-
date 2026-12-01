/** OfflineBanner, honest network state, without blocking anything. */

import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export default function OfflineBanner() {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  );

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[57] flex items-center justify-center gap-2 bg-accent2/95 px-4 py-1.5 text-[0.72rem] font-medium text-[rgb(var(--c-canvas))]"
    >
      <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
      Offline. Your timer keeps running and presence reconnects on its own.
    </div>
  );
}

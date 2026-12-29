'use client';

import { useEffect, useState } from 'react';

/**
 * Top hairline banner rendered when the browser reports offline status.
 */
export function OfflineBanner() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setOffline(!window.navigator.onLine);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full bg-carbon text-canvas-mist border-b border-canvas-mist/20 py-1.5 px-[15px] md:px-[33px] lg:px-[66px]"
      data-surface="carbon"
    >
      <div className="max-w-[1200px] mx-auto flex items-center justify-between gap-[15px]">
        <span className="mono-label text-canvas-mist">OFFLINE</span>
        <span className="text-[13px] leading-[1.5] font-thin text-graphite">
          network connection lost. playback and library changes will pause until online.
        </span>
      </div>
    </div>
  );
}

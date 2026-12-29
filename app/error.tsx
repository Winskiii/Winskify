'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { TopNav } from '@/components/chrome/TopNav';
import { Footer } from '@/components/chrome/Footer';
import { Button } from '@/components/ui/Button';
import { WarningTriangle } from '@/components/ui/WarningTriangle';

export interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    // Log error digest only; never leak sensitive data to the UI
    if (error?.digest) {
      console.error('route_error', error.digest);
    }
  }, [error]);

  return (
    <div className="min-h-screen flex flex-col bg-canvas-mist text-ink-black">
      <TopNav variant="public" wordmarkHref="/" />

      <main className="flex-1 w-full max-w-[720px] mx-auto px-[15px] md:px-[33px] py-[66px] flex flex-col items-start gap-[22px]">
        <WarningTriangle size="lg" glyph="exclamation" label="unexpected error" />
        <p className="mono-label text-graphite-ink">500 · SYSTEM FAULT</p>
        <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">
          something went wrong
        </h1>
        <p className="text-[13px] leading-[1.5] font-thin text-ink-black">
          an unexpected error interrupted this page. try reloading or return to the console.
        </p>

        <div className="pt-[15px] flex flex-wrap items-center gap-[15px]">
          <Button variant="primary" onClick={() => reset()}>
            try again
          </Button>
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center px-[16px] py-[8px] min-h-[33px] border border-ink-black text-ink-black text-[13px] leading-[1.5] font-light hover:bg-ink-black hover:text-canvas-mist"
          >
            go to dashboard
          </Link>
        </div>
      </main>

      <Footer withTransportBar={false} />
    </div>
  );
}

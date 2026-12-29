import Link from 'next/link';
import { TopNav } from '@/components/chrome/TopNav';
import { Footer } from '@/components/chrome/Footer';

export const metadata = {
  title: 'not found — wjs / spotify',
  robots: { index: false, follow: false },
};

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col bg-canvas-mist text-ink-black">
      <TopNav variant="public" wordmarkHref="/" />

      <main className="flex-1 w-full max-w-[720px] mx-auto px-[15px] md:px-[33px] py-[66px] flex flex-col items-start gap-[22px]">
        <p className="mono-label text-graphite-ink">404 · NOT FOUND</p>
        <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">
          nothing at this address
        </h1>
        <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
          the requested item, playlist, or share link could not be found or is no longer available.
        </p>

        <div className="pt-[15px] flex flex-wrap items-center gap-[15px]">
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center px-[16px] py-[8px] min-h-[33px] bg-ink-black text-canvas-mist text-[13px] leading-[1.5] font-light hover:bg-carbon"
          >
            go to dashboard
          </Link>
          <Link
            href="/"
            className="inline-flex items-center justify-center px-[16px] py-[8px] min-h-[33px] border border-ink-black text-ink-black text-[13px] leading-[1.5] font-light hover:bg-ink-black hover:text-canvas-mist"
          >
            return home
          </Link>
        </div>
      </main>

      <Footer withTransportBar={false} />
    </div>
  );
}

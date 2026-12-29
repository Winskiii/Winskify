import Link from 'next/link';
import { TopNav } from '@/components/chrome/TopNav';
import { Footer } from '@/components/chrome/Footer';
import { WarningTriangle } from '@/components/ui/WarningTriangle';

export const metadata = {
  title: 'access denied — wjs / spotify',
  robots: { index: false, follow: false },
};

export default function DeniedPage() {
  return (
    <div className="min-h-screen flex flex-col bg-canvas-mist text-ink-black">
      <TopNav variant="public" wordmarkHref="/" />

      <main className="flex-1 w-full max-w-[720px] mx-auto px-[15px] md:px-[33px] py-[66px] flex flex-col items-start gap-[22px]">
        <WarningTriangle size="lg" glyph="hand" label="access restricted" />
        <p className="mono-label text-graphite-ink">403 · ACCESS RESTRICTED</p>
        <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">
          not on the guest list
        </h1>
        <p className="text-[13px] leading-[1.5] font-thin text-ink-black">
          this console is private. ask winston for access.
        </p>

        <div className="pt-[15px] flex flex-wrap items-center gap-[15px]">
          <Link
            href="/"
            className="inline-flex items-center justify-center px-[16px] py-[8px] min-h-[33px] bg-ink-black text-canvas-mist text-[13px] leading-[1.5] font-light hover:bg-carbon"
          >
            return home
          </Link>
        </div>
      </main>

      <Footer withTransportBar={false} />
    </div>
  );
}

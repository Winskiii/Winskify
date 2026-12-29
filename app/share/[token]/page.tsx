import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp, hashIpHex } from '@/lib/security';
import { getPublicShareDisplay } from '@/lib/spotify/share-service';
import { PublicShareView } from '@/components/share/PublicShareView';
import { TopNav } from '@/components/chrome/TopNav';
import { Footer } from '@/components/chrome/Footer';
import { WarningTriangle } from '@/components/ui/WarningTriangle';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  title: 'listening catalogue — wjs / spotify',
};

interface PublicSharePageProps {
  params: Promise<{ token: string }>;
}

export default async function PublicSharePage({ params }: PublicSharePageProps) {
  const { token } = await params;

  const hdrs = await headers();
  const ip = getClientIp(hdrs);
  const rl = await checkRateLimit('share:view', `ip:${hashIpHex(ip)}`);

  if (!rl.allowed) {
    return (
      <div className="min-h-screen flex flex-col bg-canvas-mist text-ink-black">
        <TopNav variant="public" wordmarkHref="/" />
        <main className="flex-1 w-full max-w-[720px] mx-auto px-[15px] md:px-[33px] py-[66px] flex flex-col items-start gap-[22px]">
          <WarningTriangle size="md" glyph="exclamation" label="rate limited" />
          <p className="mono-label text-graphite-ink">429 · RATE LIMITED</p>
          <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">
            slow down a moment
          </h1>
          <p className="text-[13px] leading-[1.5] font-thin text-ink-black">
            too many requests to this listening catalogue. try again in{' '}
            {rl.retryAfterSeconds} seconds.
          </p>
        </main>
        <Footer withTransportBar={false} />
      </div>
    );
  }

  const data = await getPublicShareDisplay(token);
  if (!data) {
    notFound();
  }

  return <PublicShareView initialData={data} token={token} />;
}

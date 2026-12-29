import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth/require-user';
import { getAudiobook } from '@/lib/spotify/endpoints/catalog';
import { SpotifyApiError } from '@/lib/spotify/errors';
import { isSpotifyId } from '@/lib/spotify/ids';
import { AudiobookDetailClient } from '@/app/(app)/audiobook/[id]/_components/AudiobookDetailClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'audiobook — wjs / spotify',
  robots: { index: false, follow: false },
};

interface AudiobookPageProps {
  params: Promise<{ id: string }>;
}

export default async function AudiobookDetailPage({ params }: AudiobookPageProps) {
  const { id } = await params;
  if (!isSpotifyId(id)) {
    notFound();
  }

  const ctx = await requirePageUser(`/audiobook/${id}`);

  let audiobook;
  try {
    audiobook = await getAudiobook(ctx.userId, id);
  } catch (err) {
    if (err instanceof SpotifyApiError && err.code === 'not_found') {
      notFound();
    }
    if (err instanceof SpotifyApiError && err.code === 'forbidden_tier') {
      return (
        <div className="w-full max-w-[720px] mx-auto px-[15px] md:px-[33px] py-[66px] flex flex-col gap-[15px]">
          <p className="mono-label text-graphite-ink">AUDIOBOOK</p>
          <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">
            audiobook unavailable
          </h1>
          <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
            not available on this api tier.
          </p>
        </div>
      );
    }
    throw err;
  }

  return <AudiobookDetailClient audiobook={audiobook} />;
}

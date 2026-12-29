import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth/require-user';
import { NewPlaylistForm } from '@/app/(app)/playlists/new/_components/NewPlaylistForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'new playlist — wjs / spotify',
  robots: { index: false, follow: false },
};

export default async function NewPlaylistPage() {
  await requirePageUser('/playlists/new');

  return (
    <div className="w-full max-w-[720px] mx-auto px-[15px] md:px-[33px] py-[33px] flex flex-col gap-[33px]">
      <div className="border-b border-ink-black pb-[15px]">
        <p className="mono-label text-graphite-ink mb-2">PLAYLISTS · CREATE</p>
        <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">
          new playlist
        </h1>
      </div>

      <NewPlaylistForm />
    </div>
  );
}

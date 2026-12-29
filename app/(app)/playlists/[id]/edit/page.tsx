import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth/require-user';
import { decodeHtmlEntities } from '@/lib/html-entities';
import { getPlaylistDetail } from '@/lib/spotify/endpoints/playlists';
import { SpotifyApiError } from '@/lib/spotify/errors';
import { isSpotifyId } from '@/lib/spotify/ids';
import { WarningNotice } from '@/components/ui/WarningTriangle';
import { EditPlaylistClient } from '@/app/(app)/playlists/[id]/edit/_components/EditPlaylistClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'edit playlist — wjs / spotify',
  robots: { index: false, follow: false },
};

interface EditPlaylistPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditPlaylistPage({ params }: EditPlaylistPageProps) {
  const { id } = await params;
  if (!isSpotifyId(id)) {
    notFound();
  }

  const ctx = await requirePageUser(`/playlists/${id}/edit`);

  let detail;
  try {
    detail = await getPlaylistDetail(ctx.userId, id, { limit: 1, offset: 0 });
  } catch (err) {
    if (err instanceof SpotifyApiError && err.code === 'not_found') {
      notFound();
    }
    throw err;
  }

  return (
    <div className="w-full max-w-[720px] mx-auto px-[15px] md:px-[33px] py-[33px] flex flex-col gap-[33px]">
      <div className="border-b border-ink-black pb-[15px]">
        <p className="mono-label text-graphite-ink mb-2">PLAYLISTS · EDIT</p>
        <h1 className="text-[40px] leading-[1.11] font-light text-ink-black break-words">
          {detail.name}
        </h1>
      </div>

      {!detail.canEdit ? (
        <div className="flex flex-col items-start gap-[22px]">
          <WarningNotice message="this playlist is read-only. only the playlist owner or collaborators can edit details and cover artwork." />
          <Link
            href={`/playlists/${detail.id}`}
            className="text-[13px] leading-[1.5] font-thin text-ink-black hover:underline underline-offset-4"
          >
            ← back to playlist
          </Link>
        </div>
      ) : (
        <EditPlaylistClient
          detail={detail}
          decodedDescription={decodeHtmlEntities(detail.description)}
        />
      )}
    </div>
  );
}

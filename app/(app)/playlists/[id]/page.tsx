import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth/require-user';
import { decodeHtmlEntities } from '@/lib/html-entities';
import { checkFollowing } from '@/lib/spotify/endpoints/follow';
import { getPlaylistDetail } from '@/lib/spotify/endpoints/playlists';
import { SpotifyApiError } from '@/lib/spotify/errors';
import { isSpotifyId } from '@/lib/spotify/ids';
import { PlaylistDetailClient } from '@/app/(app)/playlists/[id]/_components/PlaylistDetailClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'playlist — wjs / spotify',
  robots: { index: false, follow: false },
};

interface PlaylistDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function PlaylistDetailPage({ params }: PlaylistDetailPageProps) {
  const { id } = await params;
  if (!isSpotifyId(id)) {
    notFound();
  }

  const ctx = await requirePageUser(`/playlists/${id}`);

  let detail;
  try {
    detail = await getPlaylistDetail(ctx.userId, id, { limit: 50, offset: 0 });
  } catch (err) {
    if (err instanceof SpotifyApiError && err.code === 'not_found') {
      notFound();
    }
    throw err;
  }

  let initialFollowing = false;
  try {
    const followRes = await checkFollowing(ctx.userId, 'playlist', [id]);
    initialFollowing = Boolean(followRes.following[id]);
  } catch {
    initialFollowing = false;
  }

  return (
    <PlaylistDetailClient
      initialDetail={detail}
      decodedDescription={decodeHtmlEntities(detail.description)}
      initialFollowing={initialFollowing}
    />
  );
}

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth/require-user';
import { getArtist } from '@/lib/spotify/endpoints/catalog';
import { checkFollowing } from '@/lib/spotify/endpoints/follow';
import { SpotifyApiError } from '@/lib/spotify/errors';
import { isSpotifyId } from '@/lib/spotify/ids';
import { ArtistDetailClient } from '@/app/(app)/artist/[id]/_components/ArtistDetailClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'artist — Winskify',
  robots: { index: false, follow: false },
};

interface ArtistPageProps {
  params: Promise<{ id: string }>;
}

export default async function ArtistDetailPage({ params }: ArtistPageProps) {
  const { id } = await params;
  if (!isSpotifyId(id)) {
    notFound();
  }

  const ctx = await requirePageUser(`/artist/${id}`);

  let result;
  try {
    result = await getArtist(ctx.userId, id);
  } catch (err) {
    if (err instanceof SpotifyApiError && err.code === 'not_found') {
      notFound();
    }
    throw err;
  }

  let initialFollowing = false;
  try {
    const followRes = await checkFollowing(ctx.userId, 'artist', [id]);
    initialFollowing = Boolean(followRes.following[id]);
  } catch {
    initialFollowing = false;
  }

  return (
    <ArtistDetailClient
      artist={result.artist}
      albums={result.albums}
      topTracks={result.topTracks}
      topTracksAvailable={result.topTracksAvailable}
      topTracksSource={result.topTracksSource}
      listeningStats={result.listeningStats}
      initialFollowing={initialFollowing}
    />
  );
}

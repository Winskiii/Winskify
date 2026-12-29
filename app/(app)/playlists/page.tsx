import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth/require-user';
import { getUserPlaylists } from '@/lib/spotify/endpoints/playlists';
import type { PlaylistSummaryDto } from '@/lib/types/spotify-dto';
import { PlaylistsClient } from '@/app/(app)/playlists/_components/PlaylistsClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'playlists — wjs / spotify',
  robots: { index: false, follow: false },
};

export default async function PlaylistsPage() {
  const ctx = await requirePageUser('/playlists');

  let initialItems: PlaylistSummaryDto[] = [];
  let initialTotal = 0;
  let initialHasMore = false;
  let initialError: string | null = null;

  try {
    const res = await getUserPlaylists(ctx.userId, { limit: 50, offset: 0 });
    initialItems = res.items;
    initialTotal = res.total ?? res.items.length;
    initialHasMore = res.hasMore;
  } catch {
    initialError = 'could not load playlists right now.';
  }

  return (
    <PlaylistsClient
      initialItems={initialItems}
      initialTotal={initialTotal}
      initialHasMore={initialHasMore}
      currentSpotifyUserId={ctx.spotifyUserId}
      initialError={initialError}
    />
  );
}

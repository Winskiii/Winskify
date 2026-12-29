import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth/require-user';
import { getOrCreatePublicShare } from '@/lib/db/shares';
import { getPlaybackState } from '@/lib/spotify/endpoints/player';
import { getUserPlaylists } from '@/lib/spotify/endpoints/playlists';
import { getRecentlyPlayed } from '@/lib/spotify/endpoints/recent';
import {
  captureDailySnapshotsIfEnabled,
  getTopTracks,
} from '@/lib/spotify/endpoints/top';
import { DashboardClient } from '@/app/(app)/dashboard/_components/DashboardClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'dashboard — wjs / spotify',
  robots: { index: false, follow: false },
};

export default async function DashboardPage() {
  const ctx = await requirePageUser('/dashboard');

  // Non-blocking opt-in daily snapshot capture (stores IDs + ranks only)
  void captureDailySnapshotsIfEnabled(ctx.userId).catch(() => {});

  const [playbackRes, recentRes, topTracksRes, playlistsRes, shareRes] =
    await Promise.allSettled([
      getPlaybackState(ctx.userId),
      getRecentlyPlayed(ctx.userId, { limit: 6 }),
      getTopTracks(ctx.userId, { range: 'short_term', limit: 6 }),
      getUserPlaylists(ctx.userId, { limit: 6 }),
      getOrCreatePublicShare(ctx.userId),
    ]);

  const initialPlayback =
    playbackRes.status === 'fulfilled' ? playbackRes.value : null;
  const recent =
    recentRes.status === 'fulfilled' ? recentRes.value.items : [];
  const topTracks =
    topTracksRes.status === 'fulfilled' ? topTracksRes.value.items : [];
  const topTrackDeltas =
    topTracksRes.status === 'fulfilled' ? topTracksRes.value.deltas : undefined;
  const playlists =
    playlistsRes.status === 'fulfilled' ? playlistsRes.value.items : [];
  const shareEnabled =
    shareRes.status === 'fulfilled' ? shareRes.value.enabled : false;
  const shareToken =
    shareRes.status === 'fulfilled' ? shareRes.value.share_token : '';

  return (
    <DashboardClient
      initialPlayback={initialPlayback}
      recent={recent}
      topTracks={topTracks}
      topTrackDeltas={topTrackDeltas}
      playlists={playlists}
      shareEnabled={shareEnabled}
      shareToken={shareToken}
    />
  );
}

import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth/require-user';
import { getPlaybackState } from '@/lib/spotify/endpoints/player';
import { PlayerClient } from '@/app/(app)/player/_components/PlayerClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'player — wjs / spotify',
  robots: { index: false, follow: false },
};

export default async function PlayerPage() {
  const ctx = await requirePageUser('/player');

  let initialState = null;
  try {
    initialState = await getPlaybackState(ctx.userId);
  } catch {
    initialState = null;
  }

  return <PlayerClient initialState={initialState} />;
}

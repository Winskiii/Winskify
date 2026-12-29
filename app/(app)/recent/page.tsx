import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth/require-user';
import { getRecentlyPlayed } from '@/lib/spotify/endpoints/recent';
import type { RecentPlayDto } from '@/lib/types/spotify-dto';
import { RecentClient } from '@/app/(app)/recent/_components/RecentClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'recent — wjs / spotify',
  robots: { index: false, follow: false },
};

export default async function RecentPage() {
  const ctx = await requirePageUser('/recent');

  let initialItems: RecentPlayDto[] = [];
  let initialCursor: string | null = null;
  let initialHasMore = false;
  let initialError: string | null = null;

  try {
    const res = await getRecentlyPlayed(ctx.userId, { limit: 50 });
    initialItems = res.items;
    initialCursor = res.nextCursor ?? null;
    initialHasMore = res.hasMore;
  } catch {
    initialError = 'could not load recently played tracks right now.';
  }

  return (
    <RecentClient
      initialItems={initialItems}
      initialCursor={initialCursor}
      initialHasMore={initialHasMore}
      initialError={initialError}
    />
  );
}

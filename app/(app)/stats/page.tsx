import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth/require-user';
import { getPreferences } from '@/lib/db/preferences';
import {
  getListeningInsights,
  getTopArtists,
  getTopGenres,
  getTopTracks,
} from '@/lib/spotify/endpoints/top';
import type {
  ArtistDto,
  ListeningInsightsDto,
  SnapshotDeltaDto,
  TimeRange,
  TopGenresResponseDto,
  TrackDto,
} from '@/lib/types/spotify-dto';
import { StatsClient, type TopType } from '@/app/(app)/stats/_components/StatsClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'stats — Winskify',
  robots: { index: false, follow: false },
};

interface StatsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const VALID_RANGES = new Set<TimeRange>(['short_term', 'medium_term', 'long_term']);
const VALID_TYPES = new Set<TopType>(['tracks', 'artists', 'genres', 'insights']);

export default async function StatsPage({ searchParams }: StatsPageProps) {
  const ctx = await requirePageUser('/stats');
  const [sp, prefs] = await Promise.all([searchParams, getPreferences(ctx.userId)]);

  const rawType = typeof sp.type === 'string' ? sp.type : 'tracks';
  const type: TopType = VALID_TYPES.has(rawType as TopType) ? (rawType as TopType) : 'tracks';

  const rawRange = typeof sp.range === 'string' ? sp.range : undefined;
  const range: TimeRange =
    rawRange && VALID_RANGES.has(rawRange as TimeRange)
      ? (rawRange as TimeRange)
      : prefs.default_time_range;

  let initialTracks: TrackDto[] = [];
  let initialArtists: ArtistDto[] = [];
  let initialGenres: TopGenresResponseDto | null = null;
  let initialInsights: ListeningInsightsDto | null = null;
  let initialDeltas: Record<string, SnapshotDeltaDto> | undefined;
  let initialHasMore = false;
  let initialError: string | null = null;

  try {
    if (type === 'tracks') {
      const res = await getTopTracks(ctx.userId, {
        range,
        limit: 24,
        offset: 0,
        includeDeltas: true,
      });
      initialTracks = res.items;
      initialDeltas = res.deltas;
      initialHasMore = res.hasMore && res.items.length < 50;
    } else if (type === 'artists') {
      const res = await getTopArtists(ctx.userId, {
        range,
        limit: 24,
        offset: 0,
        includeDeltas: true,
        includeStats: true,
      });
      initialArtists = res.items;
      initialDeltas = res.deltas;
      initialHasMore = res.hasMore && res.items.length < 50;
    } else if (type === 'genres') {
      initialGenres = await getTopGenres(ctx.userId, { range });
    } else {
      initialInsights = await getListeningInsights(ctx.userId, { range });
    }
  } catch {
    initialError = 'could not load stats right now. try again shortly.';
  }

  return (
    <StatsClient
      initialType={type}
      initialRange={range}
      initialTracks={initialTracks}
      initialArtists={initialArtists}
      initialGenres={initialGenres}
      initialInsights={initialInsights}
      initialDeltas={initialDeltas}
      initialHasMore={initialHasMore}
      initialError={initialError}
    />
  );
}

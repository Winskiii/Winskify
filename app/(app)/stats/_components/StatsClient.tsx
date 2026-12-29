'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch, humanizeApiError } from '@/lib/query/api';
import {
  TIME_RANGE_OPTIONS,
  formatDuration,
  formatRank,
  formatTotalDuration,
  getArtistNames,
  getBestImageUrl,
  timeRangeLabel,
} from '@/lib/query/format';
import { usePlayerAction, usePlayerRuntime } from '@/lib/query/usePlayerState';
import { useToast } from '@/lib/query/useToast';
import { CatalogGrid } from '@/components/catalog/CatalogGrid';
import { GridCard } from '@/components/catalog/GridCard';
import { SpotifyAttribution } from '@/components/chrome/SpotifyAttribution';
import { ItemActionMenu } from '@/components/menus/ItemActionMenu';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Segmented } from '@/components/ui/Segmented';
import { Skeleton } from '@/components/ui/Skeleton';
import { WarningNotice } from '@/components/ui/WarningTriangle';
import { downloadListeningSpecCard } from '@/app/(app)/stats/_components/SpecCardExporter';
import {
  DateMonthMoodAreaChart,
  HourlyMoodSwingChart,
  MoodRadarChart,
  MoodRingChart,
  type MoodRingDatum,
} from '@/components/charts/BklitCharts';
import { MOOD_ORDER, classifyGenreMood, formatGenreLabel } from '@/lib/enrichment/moods';
import type {
  ArtistDto,
  ListeningInsightsDto,
  PaginatedResponse,
  PlaylistSummaryDto,
  SnapshotDeltaDto,
  TimeRange,
  TopGenresResponseDto,
  TrackDto,
} from '@/lib/types/spotify-dto';

export type TopType = 'tracks' | 'artists' | 'genres' | 'insights';

type TopResponse<T> = PaginatedResponse<T> & {
  deltas?: Record<string, SnapshotDeltaDto>;
};

export interface StatsClientProps {
  initialType: TopType;
  initialRange: TimeRange;
  initialTracks: TrackDto[];
  initialArtists: ArtistDto[];
  initialGenres?: TopGenresResponseDto | null;
  initialInsights?: ListeningInsightsDto | null;
  initialDeltas?: Record<string, SnapshotDeltaDto>;
  initialHasMore: boolean;
  initialError?: string | null;
}

const INITIAL_LIMIT = 24;
const MAX_ITEMS = 50;

interface CachedTabData {
  tracks?: TrackDto[];
  artists?: ArtistDto[];
  genres?: TopGenresResponseDto;
  insights?: ListeningInsightsDto;
  deltas?: Record<string, SnapshotDeltaDto>;
  hasMore?: boolean;
}

export function StatsClient({
  initialType,
  initialRange,
  initialTracks,
  initialArtists,
  initialGenres = null,
  initialInsights = null,
  initialDeltas,
  initialHasMore,
  initialError = null,
}: StatsClientProps) {
  const router = useRouter();
  const { isPremium } = usePlayerRuntime();
  const { mutatePlayerAction } = usePlayerAction();
  const { showToast } = useToast();

  const [type, setType] = useState<TopType>(initialType);
  const [range, setRange] = useState<TimeRange>(initialRange);
  const [tracks, setTracks] = useState<TrackDto[]>(initialTracks);
  const [artists, setArtists] = useState<ArtistDto[]>(initialArtists);
  const [genres, setGenres] = useState<TopGenresResponseDto | null>(initialGenres);
  const [insights, setInsights] = useState<ListeningInsightsDto | null>(initialInsights);
  const [deltas, setDeltas] = useState<Record<string, SnapshotDeltaDto> | undefined>(
    initialDeltas
  );
  const [hasMore, setHasMore] = useState<boolean>(initialHasMore);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [exportingCard, setExportingCard] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const cacheRef = useRef<Map<string, CachedTabData>>(new Map());

  useEffect(() => {
    const key = `${initialType}:${initialRange}`;
    if (!initialError) {
      cacheRef.current.set(key, {
        tracks: initialType === 'tracks' ? initialTracks : undefined,
        artists: initialType === 'artists' ? initialArtists : undefined,
        genres: initialType === 'genres' && initialGenres ? initialGenres : undefined,
        insights: initialType === 'insights' && initialInsights ? initialInsights : undefined,
        deltas: initialDeltas,
        hasMore: initialHasMore,
      });
    }
    setType(initialType);
    setRange(initialRange);
    setTracks(initialTracks);
    setArtists(initialArtists);
    setGenres(initialGenres);
    setInsights(initialInsights);
    setDeltas(initialDeltas);
    setHasMore(initialHasMore);
    setError(initialError);
  }, [
    initialType,
    initialRange,
    initialTracks,
    initialArtists,
    initialGenres,
    initialInsights,
    initialDeltas,
    initialHasMore,
    initialError,
  ]);

  const fetchTop = useCallback(
    async (nextType: TopType, nextRange: TimeRange, offset: number, append: boolean) => {
      const cacheKey = `${nextType}:${nextRange}`;

      if (!append) {
        const cached = cacheRef.current.get(cacheKey);
        if (cached) {
          if (nextType === 'tracks' && cached.tracks) {
            setTracks(cached.tracks);
            setDeltas(cached.deltas);
            setHasMore(Boolean(cached.hasMore));
            setError(null);
            return;
          }
          if (nextType === 'artists' && cached.artists) {
            setArtists(cached.artists);
            setDeltas(cached.deltas);
            setHasMore(Boolean(cached.hasMore));
            setError(null);
            return;
          }
          if (nextType === 'genres' && cached.genres) {
            setGenres(cached.genres);
            setHasMore(false);
            setError(null);
            return;
          }
          if (nextType === 'insights' && cached.insights) {
            setInsights(cached.insights);
            setHasMore(false);
            setError(null);
            return;
          }
        }
      }

      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        if (nextType === 'genres') {
          const res = await apiFetch<TopGenresResponseDto>(
            `/api/top?type=genres&range=${encodeURIComponent(nextRange)}`
          );
          setGenres(res);
          setHasMore(false);
          cacheRef.current.set(cacheKey, { genres: res, hasMore: false });
          return;
        }

        if (nextType === 'insights') {
          const res = await apiFetch<ListeningInsightsDto>(
            `/api/top?type=insights&range=${encodeURIComponent(nextRange)}`
          );
          setInsights(res);
          setHasMore(false);
          cacheRef.current.set(cacheKey, { insights: res, hasMore: false });
          return;
        }

        const limit = append ? Math.min(26, MAX_ITEMS - offset) : INITIAL_LIMIT;
        const params = new URLSearchParams({
          type: nextType,
          range: nextRange,
          offset: String(offset),
          limit: String(limit),
        });

        if (nextType === 'tracks') {
          const res = await apiFetch<TopResponse<TrackDto>>(`/api/top?${params.toString()}`);
          setTracks((prev) => {
            const merged = append ? [...prev, ...res.items] : res.items;
            const nextHasMore = res.hasMore && merged.length < MAX_ITEMS;
            setHasMore(nextHasMore);
            cacheRef.current.set(cacheKey, {
              tracks: merged,
              deltas: append && deltas && res.deltas ? { ...deltas, ...res.deltas } : res.deltas,
              hasMore: nextHasMore,
            });
            return merged;
          });
          setDeltas((prev) =>
            append && prev && res.deltas ? { ...prev, ...res.deltas } : res.deltas
          );
        } else {
          const res = await apiFetch<TopResponse<ArtistDto>>(`/api/top?${params.toString()}`);
          setArtists((prev) => {
            const merged = append ? [...prev, ...res.items] : res.items;
            const nextHasMore = res.hasMore && merged.length < MAX_ITEMS;
            setHasMore(nextHasMore);
            cacheRef.current.set(cacheKey, {
              artists: merged,
              deltas: append && deltas && res.deltas ? { ...deltas, ...res.deltas } : res.deltas,
              hasMore: nextHasMore,
            });
            return merged;
          });
          setDeltas((prev) =>
            append && prev && res.deltas ? { ...prev, ...res.deltas } : res.deltas
          );
        }
      } catch (err) {
        setError(humanizeApiError(err));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [deltas]
  );

  const syncUrlAndLoad = (nextType: TopType, nextRange: TimeRange) => {
    setType(nextType);
    setRange(nextRange);
    const params = new URLSearchParams({ type: nextType, range: nextRange });
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `/stats?${params.toString()}`);
    }
    void fetchTop(nextType, nextRange, 0, false);
  };

  const handleSaveTopPlaylist = async () => {
    if (savingPlaylist) return;
    setSavingPlaylist(true);
    try {
      const topRes = await apiFetch<TopResponse<TrackDto>>(
        `/api/top?type=tracks&range=${encodeURIComponent(range)}&limit=50&offset=0`
      );
      const uris = topRes.items.filter((t) => !t.isLocal).map((t) => t.uri);
      if (uris.length === 0) {
        showToast({ message: 'no top tracks available to save.', variant: 'warning' });
        return;
      }

      const dateTag = new Date().toISOString().slice(0, 7);
      const created = await apiFetch<PlaylistSummaryDto>('/api/playlists', {
        method: 'POST',
        body: JSON.stringify({
          name: `Winskify Top ${uris.length} · ${timeRangeLabel(range)} (${dateTag})`,
          description: `Generated by Winskify from your top tracks (${timeRangeLabel(range)}).`,
          isPublic: false,
          collaborative: false,
        }),
      });

      await apiFetch(`/api/playlists/${encodeURIComponent(created.id)}/items`, {
        method: 'POST',
        body: JSON.stringify({ uris }),
      });

      showToast({
        message: `saved ${uris.length} tracks to "${created.name}"`,
        action: {
          label: 'open playlist',
          onClick: () => router.push(`/playlists/${created.id}`),
        },
      });
    } catch (err) {
      showToast({ message: humanizeApiError(err), variant: 'warning' });
    } finally {
      setSavingPlaylist(false);
    }
  };

  const handleExportSpecCard = async () => {
    if (exportingCard) return;
    setExportingCard(true);
    try {
      const cachedTracks = cacheRef.current.get(`tracks:${range}`)?.tracks;
      const cachedArtists = cacheRef.current.get(`artists:${range}`)?.artists;
      const cachedGenres = cacheRef.current.get(`genres:${range}`)?.genres;

      const [tracksData, artistsData, genresData] = await Promise.all([
        cachedTracks
          ? Promise.resolve(cachedTracks)
          : apiFetch<TopResponse<TrackDto>>(
              `/api/top?type=tracks&range=${encodeURIComponent(range)}&limit=10&offset=0`
            ).then((r) => r.items),
        cachedArtists
          ? Promise.resolve(cachedArtists)
          : apiFetch<TopResponse<ArtistDto>>(
              `/api/top?type=artists&range=${encodeURIComponent(range)}&limit=10&offset=0`
            ).then((r) => r.items),
        cachedGenres
          ? Promise.resolve(cachedGenres.items)
          : apiFetch<TopGenresResponseDto>(
              `/api/top?type=genres&range=${encodeURIComponent(range)}`
            ).then((r) => r.items),
      ]);

      await downloadListeningSpecCard({
        range,
        tracks: tracksData,
        artists: artistsData,
        genres: genresData,
      });
      showToast('downloaded Winskify listening card PNG');
    } catch (err) {
      showToast({ message: humanizeApiError(err), variant: 'warning' });
    } finally {
      setExportingCard(false);
    }
  };

  const { moodRingData, moodRingTotalMs, moodRingUnit } = useMemo(() => {
    const topGenres = insights?.topGenres ?? [];
    const totalTracksInGenres = topGenres.reduce((sum, g) => sum + g.trackCount, 0);
    const useTrackCounts = totalTracksInGenres > 0;

    if (topGenres.length > 0) {
      const byMood = new Map<
        (typeof MOOD_ORDER)[number],
        { value: number; durationMs: number; topGenre: string | null; topGenreScore: number }
      >();

      let grandTotal = 0;
      let grandDurationMs = 0;

      for (const g of topGenres) {
        const mood = classifyGenreMood(g.genre);
        const val = useTrackCounts ? g.trackCount : g.count;
        if (val <= 0) continue;

        grandTotal += val;
        grandDurationMs += g.totalDurationMs;

        const existing = byMood.get(mood);
        if (existing) {
          existing.value += val;
          existing.durationMs += g.totalDurationMs;
          if (val > existing.topGenreScore) {
            existing.topGenreScore = val;
            existing.topGenre = formatGenreLabel(g.genre);
          }
        } else {
          byMood.set(mood, {
            value: val,
            durationMs: g.totalDurationMs,
            topGenre: formatGenreLabel(g.genre),
            topGenreScore: val,
          });
        }
      }

      const items: MoodRingDatum[] = MOOD_ORDER.map((mood) => {
        const entry = byMood.get(mood);
        const value = entry?.value ?? 0;
        return {
          mood,
          value,
          percent: grandTotal > 0 ? Math.round((value / grandTotal) * 100) : 0,
          durationMs: entry?.durationMs ?? 0,
          topGenre: entry?.topGenre ?? null,
        };
      }).sort((a, b) => b.value - a.value);

      return {
        moodRingData: items,
        moodRingTotalMs: grandDurationMs,
        moodRingUnit: useTrackCounts ? 'TOP SONGS' : 'TOP ARTISTS',
      };
    }

    return { moodRingData: [] as MoodRingDatum[], moodRingTotalMs: 0, moodRingUnit: 'TOP SONGS' };
  }, [insights?.topGenres]);

  const currentCount = type === 'tracks' ? tracks.length : type === 'artists' ? artists.length : 0;
  const canLoadMore =
    (type === 'tracks' || type === 'artists') && hasMore && currentCount < MAX_ITEMS;
  const maxGenreWeight = genres?.items[0]?.weight ?? 1;

  return (
    <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[33px] flex flex-col gap-[33px]">
      {/* Page header + quick tools */}
      <div className="flex flex-wrap items-end justify-between gap-[15px]">
        <div>
          <p className="mono-label text-graphite-ink mb-1">LISTENING ANALYTICS</p>
          <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">stats</h1>
        </div>

        <div className="flex flex-wrap items-center gap-[12px]">
          <Button
            variant="secondary"
            size="sm"
            disabled={savingPlaylist}
            onClick={() => void handleSaveTopPlaylist()}
          >
            <Icon name="plus" size={14} />
            <span>{savingPlaylist ? 'saving playlist…' : 'save top as playlist'}</span>
          </Button>

          <Button
            variant="primary"
            size="sm"
            disabled={exportingCard}
            onClick={() => void handleExportSpecCard()}
          >
            <Icon name="download" size={14} />
            <span>{exportingCard ? 'rendering card…' : 'export spec card'}</span>
          </Button>

          <SpotifyAttribution surface="canvas" showText={false} />
        </div>
      </div>

      {/* Ruled controls bar */}
      <div className="border-t border-b border-ink-black py-[15px] flex flex-wrap items-center justify-between gap-[15px]">
        <Segmented
          ariaLabel="stats category"
          value={type}
          onChange={(next) => syncUrlAndLoad(next, range)}
          options={[
            { value: 'tracks', label: 'tracks' },
            { value: 'artists', label: 'artists' },
            { value: 'genres', label: 'genres' },
            { value: 'insights', label: 'insights' },
          ]}
        />

        <Segmented
          ariaLabel="stats time range"
          value={range}
          onChange={(next) => syncUrlAndLoad(type, next)}
          options={TIME_RANGE_OPTIONS}
        />
      </div>

      {error ? <WarningNotice message={error} /> : null}

      {/* Content */}
      {type === 'tracks' ? (
        <CatalogGrid
          columns={3}
          loading={loading}
          skeletonCount={12}
          emptyMessage="no top tracks found for this time range."
        >
          {tracks.map((track, idx) => (
            <GridCard
              key={`${track.id}-${idx}`}
              rank={idx + 1}
              delta={deltas?.[track.id] ?? null}
              title={track.name}
              subtitleNode={
                track.artists.length > 0 ? (
                  <>
                    {track.artists.map((artist, aIdx) => (
                      <span key={`${artist.id || artist.name}-${aIdx}`}>
                        {artist.id ? (
                          <Link
                            href={`/artist/${artist.id}`}
                            className="hover:text-ink-black hover:underline underline-offset-4"
                          >
                            {artist.name}
                          </Link>
                        ) : (
                          <span>{artist.name}</span>
                        )}
                        {aIdx < track.artists.length - 1 ? ', ' : ''}
                      </span>
                    ))}
                  </>
                ) : null
              }
              imageUrl={getBestImageUrl(track.album.images, 400)}
              href={track.album.id ? `/album/${track.album.id}` : undefined}
              spotifyUrl={track.spotifyUrl}
              onPlay={
                isPremium
                  ? () => mutatePlayerAction({ action: 'play', uris: [track.uri] })
                  : undefined
              }
              actionMenu={
                <ItemActionMenu
                  itemType="track"
                  id={track.id}
                  name={track.name}
                  uri={track.uri}
                  spotifyUrl={track.spotifyUrl}
                />
              }
            />
          ))}
        </CatalogGrid>
      ) : type === 'artists' ? (
        <CatalogGrid
          columns={3}
          loading={loading}
          skeletonCount={12}
          emptyMessage="no top artists found for this time range."
        >
          {artists.map((artist, idx) => {
            const loggedMs = artist.loggedDurationMs ?? 0;
            const loggedCount = artist.loggedPlayCount ?? 0;
            const topTrackCount = artist.topTracksCount ?? 0;
            const topTrackMs = artist.topTracksDurationMs ?? 0;

            const genreLine =
              artist.genres.length > 0
                ? artist.genres
                    .slice(0, 2)
                    .map((g) => formatGenreLabel(g))
                    .join(' · ')
                : null;

            let metaLine: string | null = null;
            if (loggedCount > 0 && loggedMs > 0) {
              const base = `${formatTotalDuration(loggedMs)} LISTENED · ${loggedCount} ${
                loggedCount === 1 ? 'PLAY' : 'PLAYS'
              }`;
              metaLine =
                topTrackCount > 0
                  ? `${base} · ${topTrackCount} TOP ${topTrackCount === 1 ? 'SONG' : 'SONGS'}`
                  : base;
            } else if (topTrackCount > 0 && topTrackMs > 0) {
              metaLine = `${topTrackCount} TOP ${
                topTrackCount === 1 ? 'SONG' : 'SONGS'
              } · ${formatTotalDuration(topTrackMs)} RUNTIME`;
            }

            return (
              <GridCard
                key={`${artist.id}-${idx}`}
                rank={idx + 1}
                delta={deltas?.[artist.id] ?? null}
                title={artist.name}
                subtitle={genreLine}
                meta={metaLine}
                imageUrl={getBestImageUrl(artist.images, 400)}
                href={`/artist/${artist.id}`}
                spotifyUrl={artist.spotifyUrl}
                onPlay={
                  isPremium
                    ? () =>
                        mutatePlayerAction({
                          action: 'play',
                          contextUri: artist.uri,
                        })
                    : undefined
                }
                actionMenu={
                  <ItemActionMenu
                    itemType="artist"
                    id={artist.id}
                    name={artist.name}
                    uri={artist.uri}
                    spotifyUrl={artist.spotifyUrl}
                  />
                }
              />
            );
          })}
        </CatalogGrid>
      ) : type === 'genres' ? (
        loading ? (
          <div className="flex flex-col gap-3">
            {Array.from({ length: 10 }).map((_, idx) => (
              <Skeleton key={idx} className="h-[52px] w-full" />
            ))}
          </div>
        ) : !genres || genres.items.length === 0 ? (
          <div className="py-[33px] border-b border-steel-gray flex flex-col gap-2">
            <p className="text-[13px] leading-[1.5] text-ink-black">
              no genre metadata available for this time range right now.
            </p>
            <p className="text-[13px] leading-[1.5] text-graphite-ink">
              spotify 2026 personal-tier apps omit artist genres; enrichment will retry on the next
              request.
            </p>
          </div>
        ) : (
          <section aria-label="top genres ranking" className="flex flex-col gap-[24px]">
            {/* 4-cell factual summary bar for the active time range (4 weeks / 6 months / 1 year) */}
            <div className="grid grid-cols-2 md:grid-cols-4 border-t border-l border-steel-gray rounded-[8px] overflow-hidden">
              <div className="p-[16px] bg-surface-white border-r border-b border-steel-gray">
                <p className="mono-label text-[10px] text-graphite-ink">
                  GENRES · {timeRangeLabel(range).toUpperCase()}
                </p>
                <p className="text-[24px] leading-[1.2] font-light text-ink-black mt-1.5">
                  {genres.items.length}
                </p>
                <p className="text-[12px] text-graphite-ink mt-1">
                  from {genres.artistSampleSize} top artists
                </p>
              </div>
              <div className="p-[16px] bg-surface-white border-r border-b border-steel-gray">
                <p className="mono-label text-[10px] text-graphite-ink">TOP SONGS &amp; RUNTIME</p>
                <p className="text-[24px] leading-[1.2] font-light text-ink-black mt-1.5">
                  {genres.trackSampleSize} songs
                </p>
                <p className="text-[12px] text-graphite-ink mt-1">
                  {formatTotalDuration(genres.totalTrackDurationMs)} total duration
                </p>
              </div>
              <div className="p-[16px] bg-surface-white border-r border-b border-steel-gray">
                <p className="mono-label text-[10px] text-graphite-ink">#1 DOMINANT GENRE</p>
                <p className="text-[22px] leading-[1.2] font-light text-ink-black mt-1.5 truncate">
                  {formatGenreLabel(genres.items[0]?.genre ?? '—')}
                </p>
                <p className="text-[12px] text-graphite-ink mt-1 truncate">
                  {genres.items[0]
                    ? `${genres.items[0].trackCount} songs · ${formatTotalDuration(
                        genres.items[0].totalDurationMs
                      )}`
                    : '—'}
                </p>
              </div>
              <div className="p-[16px] bg-surface-white border-r border-b border-steel-gray">
                <p className="mono-label text-[10px] text-graphite-ink">LOGGED PLAYS IN WINDOW</p>
                <p className="text-[24px] leading-[1.2] font-light text-ink-black mt-1.5">
                  {genres.loggedPlaysCount}
                </p>
                <p className="text-[12px] text-graphite-ink mt-1">
                  {formatTotalDuration(genres.loggedDurationMs)} listened
                </p>
              </div>
            </div>

            <div className="flex flex-col">
              <div className="pb-2 border-b border-ink-black flex flex-wrap items-baseline justify-between gap-2">
                <span className="mono-label text-ink-black">
                  WEIGHTED GENRE RANKING · {timeRangeLabel(range).toUpperCase()}
                </span>
                <span className="mono-label text-graphite-ink">
                  {genres.artistSampleSize} ARTISTS · {genres.trackSampleSize} TOP SONGS ·{' '}
                  {genres.source === 'itunes' ? 'ENRICHED VIA APPLE CATALOG' : 'SPOTIFY CATALOG'}
                </span>
              </div>

              <ol className="divide-y divide-steel-gray border-b border-steel-gray">
                {genres.items.map((item, idx) => {
                  const barPct = Math.max(4, Math.round((item.weight / maxGenreWeight) * 100));
                  const genreMinsLabel = formatTotalDuration(item.totalDurationMs);
                  const loggedMinsLabel = formatTotalDuration(item.loggedDurationMs);
                  return (
                    <li
                      key={item.genre}
                      className="py-[14px] px-2 grid grid-cols-[36px_minmax(0,1fr)] md:grid-cols-[44px_240px_minmax(0,1fr)_168px] gap-x-[15px] gap-y-2 items-center hover:bg-surface-white/70 transition-colors duration-[120ms] ease-linear"
                    >
                      <span className="mono-label text-graphite-ink text-right">
                        {formatRank(idx + 1)}
                      </span>

                      <div className="min-w-0">
                        <p className="text-[15px] leading-[1.3] font-medium text-ink-black truncate">
                          {formatGenreLabel(item.genre)}
                        </p>
                        <p className="mono-label text-[11px] text-graphite-ink mt-0.5">
                          {item.count} {item.count === 1 ? 'ARTIST' : 'ARTISTS'} ·{' '}
                          {item.trackCount} {item.trackCount === 1 ? 'SONG' : 'SONGS'} ·{' '}
                          {genreMinsLabel.toUpperCase()}
                        </p>
                        {item.loggedPlayCount > 0 ? (
                          <p className="mono-label text-[10px] text-ink-black/70 mt-0.5">
                            {item.loggedPlayCount}{' '}
                            {item.loggedPlayCount === 1 ? 'LOGGED PLAY' : 'LOGGED PLAYS'} (
                            {loggedMinsLabel})
                          </p>
                        ) : null}
                      </div>

                      <div className="col-start-2 md:col-start-3 flex flex-col gap-1.5 min-w-0">
                        <div className="w-full h-[6px] rounded-[2px] bg-steel-gray overflow-hidden relative">
                          <div
                            className={`h-full ${idx === 0 ? 'bg-amber' : 'bg-ink-black'}`}
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-graphite-ink">
                          {item.topArtists.map((artist, aIdx) => (
                            <span key={artist.id} className="inline-flex items-center gap-2">
                              <Link
                                href={`/artist/${artist.id}`}
                                className="hover:text-ink-black hover:underline underline-offset-4"
                              >
                                {artist.name}
                              </Link>
                              {aIdx < item.topArtists.length - 1 ? (
                                <span aria-hidden="true">·</span>
                              ) : null}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="hidden md:flex flex-col items-end text-right shrink-0">
                        <span className="mono-label text-[12px] font-medium text-ink-black">
                          {item.trackCount} {item.trackCount === 1 ? 'song' : 'songs'} ·{' '}
                          {genreMinsLabel}
                        </span>
                        <span className="mono-label text-[11px] text-graphite-ink mt-0.5">
                          {item.sharePercent}% share
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>
        )
      ) : loading || !insights ? (
        <div className="flex flex-col gap-[22px]">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-[15px]">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-[88px] w-full" />
            ))}
          </div>
          <Skeleton className="h-[220px] w-full" />
        </div>
      ) : (
        <div className="flex flex-col gap-[44px]">
          {/* 4-cell KPI readout */}
          <section
            aria-label="listening profile metrics"
            className="grid grid-cols-2 md:grid-cols-4 border-t border-l border-steel-gray"
          >
            <div className="p-[18px] bg-surface-white border-r border-b border-steel-gray">
              <p className="mono-label text-graphite-ink">AVG TRACK LENGTH</p>
              <p className="text-[26px] leading-[1.2] font-light text-ink-black mt-2">
                {formatDuration(insights.averageDurationMs)}
              </p>
              <p className="text-[12px] text-graphite-ink mt-1">
                total {formatTotalDuration(insights.totalDurationMs)}
              </p>
            </div>
            <div className="p-[18px] bg-surface-white border-r border-b border-steel-gray">
              <p className="mono-label text-graphite-ink">ARTIST DIVERSITY</p>
              <p className="text-[26px] leading-[1.2] font-light text-ink-black mt-2">
                {insights.uniqueArtists}
              </p>
              <p className="text-[12px] text-graphite-ink mt-1">
                across top {insights.sampleTracks} tracks
              </p>
            </div>
            <div className="p-[18px] bg-surface-white border-r border-b border-steel-gray">
              <p className="mono-label text-graphite-ink">UNIQUE ALBUMS</p>
              <p className="text-[26px] leading-[1.2] font-light text-ink-black mt-2">
                {insights.uniqueAlbums}
              </p>
              <p className="text-[12px] text-graphite-ink mt-1">
                {insights.oldestTrack && insights.newestTrack
                  ? `${insights.oldestTrack.releaseYear}–${insights.newestTrack.releaseYear} span`
                  : 'catalogue span'}
              </p>
            </div>
            <div className="p-[18px] bg-surface-white border-r border-b border-steel-gray">
              <p className="mono-label text-graphite-ink">EXPLICIT RATIO</p>
              <p className="text-[26px] leading-[1.2] font-light text-ink-black mt-2">
                {insights.explicitPercent}%
              </p>
              <p className="text-[12px] text-graphite-ink mt-1">
                {100 - insights.explicitPercent}% clean
              </p>
            </div>
          </section>

          {/* Bklit-inspired Mood Distribution Ring + 6-Axis Listening DNA Radar (both tied to selected range) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[22px]">
            <MoodRingChart
              data={moodRingData}
              totalLabel={moodRingUnit}
              rangeLabel={timeRangeLabel(range)}
              totalDurationMs={moodRingTotalMs}
            />
            <MoodRadarChart
              topGenres={insights.topGenres}
              rangeLabel={timeRangeLabel(range)}
            />
          </div>

          {/* 24-Hour Stacked Mood Swing & Dominant Genre by Hour */}
          <HourlyMoodSwingChart
            plays={insights.recentPlaysEnriched}
            coverage={insights.historyCoverage}
            rangeLabel={timeRangeLabel(range)}
            onPlayTrack={
              isPremium
                ? (uri) => mutatePlayerAction({ action: 'play', uris: [uri] })
                : undefined
            }
          />

          {/* Date & Month Area Trend + Chronological Mood Log */}
          <DateMonthMoodAreaChart
            plays={insights.recentPlaysEnriched}
            onPlayTrack={
              isPremium
                ? (uri) => mutatePlayerAction({ action: 'play', uris: [uri] })
                : undefined
            }
          />

          {/* Top Albums derived from Top 50 Tracks */}
          {insights.topAlbums.length > 0 ? (
            <section aria-label="top albums" className="flex flex-col gap-[18px]">
              <div className="border-b border-ink-black pb-2 flex items-baseline justify-between">
                <h2 className="mono-label text-ink-black">01 / TOP ALBUMS IN ROTATION</h2>
                <span className="mono-label text-graphite-ink">FROM TOP 50 TRACKS</span>
              </div>
              <CatalogGrid columns={3}>
                {insights.topAlbums.map((album, idx) => (
                  <GridCard
                    key={album.id}
                    rank={idx + 1}
                    title={album.name}
                    subtitle={`${album.artistNames} · ${album.trackCount} top ${
                      album.trackCount === 1 ? 'track' : 'tracks'
                    }`}
                    imageUrl={album.imageUrl}
                    href={`/album/${album.id}`}
                    spotifyUrl={album.spotifyUrl}
                    onPlay={
                      isPremium
                        ? () => mutatePlayerAction({ action: 'play', contextUri: album.uri })
                        : undefined
                    }
                  />
                ))}
              </CatalogGrid>
            </section>
          ) : null}

          {/* Release Decades + Track Length Extremes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[33px]">
            <section aria-label="release decades" className="flex flex-col gap-[15px]">
              <div className="border-b border-ink-black pb-2 flex items-baseline justify-between">
                <h2 className="mono-label text-ink-black">02 / RELEASE ERAS</h2>
                <span className="mono-label text-graphite-ink">DECADE SPREAD</span>
              </div>

              {insights.decades.length === 0 ? (
                <p className="text-[13px] text-graphite-ink">no release date data available.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {insights.decades.map((d) => (
                    <div
                      key={d.decade}
                      className="grid grid-cols-[54px_1fr_72px] items-center gap-3"
                    >
                      <span className="mono-label text-ink-black">{d.decade}</span>
                      <div className="w-full h-[8px] rounded-[2px] bg-steel-gray overflow-hidden">
                        <div
                          className="h-full bg-ink-black"
                          style={{ width: `${Math.max(4, d.percent)}%` }}
                        />
                      </div>
                      <span className="mono-label text-graphite-ink text-right">
                        {d.count} ({d.percent}%)
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {insights.oldestTrack && insights.newestTrack ? (
                <div className="pt-3 border-t border-steel-gray grid grid-cols-2 gap-3 text-[12px]">
                  <div>
                    <p className="mono-label text-[10px] text-graphite-ink">OLDEST TOP TRACK</p>
                    <p className="text-ink-black font-medium truncate mt-0.5">
                      {insights.oldestTrack.name} ({insights.oldestTrack.releaseYear})
                    </p>
                    <p className="text-graphite-ink truncate">{insights.oldestTrack.artist}</p>
                  </div>
                  <div>
                    <p className="mono-label text-[10px] text-graphite-ink">NEWEST TOP TRACK</p>
                    <p className="text-ink-black font-medium truncate mt-0.5">
                      {insights.newestTrack.name} ({insights.newestTrack.releaseYear})
                    </p>
                    <p className="text-graphite-ink truncate">{insights.newestTrack.artist}</p>
                  </div>
                </div>
              ) : null}
            </section>

            {/* Replay Radar + Shortest/Longest */}
            <section aria-label="track length and replays" className="flex flex-col gap-[15px]">
              <div className="border-b border-ink-black pb-2 flex items-baseline justify-between">
                <h2 className="mono-label text-ink-black">03 / TRACK EXTREMES &amp; REPLAYS</h2>
                <span className="mono-label text-graphite-ink">
                  {insights.historyCoverage.totalPlays} LOGGED PLAYS
                </span>
              </div>

              {insights.shortestTrack && insights.longestTrack ? (
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-[8px] bg-surface-white border border-steel-gray">
                    <p className="mono-label text-[10px] text-graphite-ink">SHORTEST TOP TRACK</p>
                    <p className="text-[13px] text-ink-black font-medium truncate mt-1">
                      {insights.shortestTrack.name}
                    </p>
                    <p className="text-[12px] text-graphite-ink truncate">
                      {insights.shortestTrack.artist} ·{' '}
                      {formatDuration(insights.shortestTrack.durationMs)}
                    </p>
                  </div>
                  <div className="p-3 rounded-[8px] bg-surface-white border border-steel-gray">
                    <p className="mono-label text-[10px] text-graphite-ink">LONGEST TOP TRACK</p>
                    <p className="text-[13px] text-ink-black font-medium truncate mt-1">
                      {insights.longestTrack.name}
                    </p>
                    <p className="text-[12px] text-graphite-ink truncate">
                      {insights.longestTrack.artist} ·{' '}
                      {formatDuration(insights.longestTrack.durationMs)}
                    </p>
                  </div>
                </div>
              ) : null}

              {insights.mostReplayedRecent.length > 0 ? (
                <div className="divide-y divide-steel-gray border-t border-b border-steel-gray">
                  {insights.mostReplayedRecent.map((entry) => (
                    <div
                      key={entry.track.id || entry.track.uri}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <button
                          type="button"
                          disabled={!isPremium}
                          onClick={() =>
                            mutatePlayerAction({ action: 'play', uris: [entry.track.uri] })
                          }
                          className="text-[13px] font-medium text-ink-black hover:underline underline-offset-4 truncate block text-left cursor-pointer disabled:cursor-default"
                        >
                          {entry.track.name}
                        </button>
                        <p className="text-[12px] text-graphite-ink truncate">
                          {getArtistNames(entry.track.artists)}
                        </p>
                      </div>
                      <span className="mono-label px-2 py-0.5 rounded-[4px] border border-ink-black text-ink-black shrink-0">
                        {entry.playCount}×
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[13px] text-graphite-ink">
                  no repeated tracks in your last 50 plays — high variety!
                </p>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Load more up to 50 */}
      {canLoadMore && !loading ? (
        <div className="pt-[15px] border-t border-steel-gray flex items-center justify-between gap-[15px]">
          <span className="mono-label text-graphite-ink">
            SHOWING {currentCount} OF UP TO {MAX_ITEMS}
          </span>
          <Button
            variant="secondary"
            disabled={loadingMore}
            onClick={() => void fetchTop(type, range, currentCount, true)}
          >
            {loadingMore ? 'loading…' : 'load more'}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

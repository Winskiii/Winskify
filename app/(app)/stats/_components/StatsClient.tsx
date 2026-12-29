'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch, humanizeApiError } from '@/lib/query/api';
import {
  TIME_RANGE_OPTIONS,
  formatRank,
  getArtistNames,
  getBestImageUrl,
} from '@/lib/query/format';
import { usePlayerAction, usePlayerRuntime } from '@/lib/query/usePlayerState';
import { CatalogGrid } from '@/components/catalog/CatalogGrid';
import { GridCard } from '@/components/catalog/GridCard';
import { SpotifyAttribution } from '@/components/chrome/SpotifyAttribution';
import { ItemActionMenu } from '@/components/menus/ItemActionMenu';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { Skeleton } from '@/components/ui/Skeleton';
import { WarningNotice } from '@/components/ui/WarningTriangle';
import type {
  ArtistDto,
  PaginatedResponse,
  SnapshotDeltaDto,
  TimeRange,
  TopGenresResponseDto,
  TrackDto,
} from '@/lib/types/spotify-dto';

export type TopType = 'tracks' | 'artists' | 'genres';

type TopResponse<T> = PaginatedResponse<T> & {
  deltas?: Record<string, SnapshotDeltaDto>;
};

export interface StatsClientProps {
  initialType: TopType;
  initialRange: TimeRange;
  initialTracks: TrackDto[];
  initialArtists: ArtistDto[];
  initialGenres?: TopGenresResponseDto | null;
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
  deltas?: Record<string, SnapshotDeltaDto>;
  hasMore?: boolean;
}

export function StatsClient({
  initialType,
  initialRange,
  initialTracks,
  initialArtists,
  initialGenres = null,
  initialDeltas,
  initialHasMore,
  initialError = null,
}: StatsClientProps) {
  const router = useRouter();
  const { isPremium } = usePlayerRuntime();
  const { mutatePlayerAction } = usePlayerAction();

  const [type, setType] = useState<TopType>(initialType);
  const [range, setRange] = useState<TimeRange>(initialRange);
  const [tracks, setTracks] = useState<TrackDto[]>(initialTracks);
  const [artists, setArtists] = useState<ArtistDto[]>(initialArtists);
  const [genres, setGenres] = useState<TopGenresResponseDto | null>(initialGenres);
  const [deltas, setDeltas] = useState<Record<string, SnapshotDeltaDto> | undefined>(
    initialDeltas
  );
  const [hasMore, setHasMore] = useState<boolean>(initialHasMore);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  // Instant client-side cache per (type, range) so switching tabs/ranges feels immediate
  const cacheRef = useRef<Map<string, CachedTabData>>(new Map());

  useEffect(() => {
    const key = `${initialType}:${initialRange}`;
    if (!initialError) {
      cacheRef.current.set(key, {
        tracks: initialType === 'tracks' ? initialTracks : undefined,
        artists: initialType === 'artists' ? initialArtists : undefined,
        genres: initialType === 'genres' && initialGenres ? initialGenres : undefined,
        deltas: initialDeltas,
        hasMore: initialHasMore,
      });
    }
    setType(initialType);
    setRange(initialRange);
    setTracks(initialTracks);
    setArtists(initialArtists);
    setGenres(initialGenres);
    setDeltas(initialDeltas);
    setHasMore(initialHasMore);
    setError(initialError);
  }, [
    initialType,
    initialRange,
    initialTracks,
    initialArtists,
    initialGenres,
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
        }
      }

      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        if (nextType === 'genres') {
          const params = new URLSearchParams({
            type: 'genres',
            range: nextRange,
          });
          const res = await apiFetch<TopGenresResponseDto>(`/api/top?${params.toString()}`);
          setGenres(res);
          setHasMore(false);
          cacheRef.current.set(cacheKey, { genres: res, hasMore: false });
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
    router.replace(`/stats?${params.toString()}`, { scroll: false });
    void fetchTop(nextType, nextRange, 0, false);
  };

  const currentCount = type === 'tracks' ? tracks.length : type === 'artists' ? artists.length : 0;
  const canLoadMore = type !== 'genres' && hasMore && currentCount < MAX_ITEMS;
  const maxGenreWeight = genres?.items[0]?.weight ?? 1;

  return (
    <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[33px] flex flex-col gap-[33px]">
      {/* Page header */}
      <div className="flex flex-wrap items-baseline justify-between gap-[15px]">
        <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">stats</h1>
        <SpotifyAttribution surface="canvas" showText />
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
              subtitle={getArtistNames(track.artists)}
              imageUrl={getBestImageUrl(track.album.images, 400)}
              href={`/album/${track.album.id}`}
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
          {artists.map((artist, idx) => (
            <GridCard
              key={`${artist.id}-${idx}`}
              rank={idx + 1}
              delta={deltas?.[artist.id] ?? null}
              title={artist.name}
              subtitle={artist.genres.slice(0, 2).join(', ') || undefined}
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
          ))}
        </CatalogGrid>
      ) : loading ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 10 }).map((_, idx) => (
            <Skeleton key={idx} className="h-[52px] w-full" />
          ))}
        </div>
      ) : !genres || genres.items.length === 0 ? (
        <div className="py-[33px] border-b border-steel-gray flex flex-col gap-2">
          <p className="text-[13px] leading-[1.5] text-ink-black">
            no genre metadata returned for your top artists in this time range.
          </p>
          <p className="text-[13px] leading-[1.5] text-graphite-ink">
            spotify occasionally omits genre tags for newer artists or personal-tier responses.
            try switching the time range above.
          </p>
        </div>
      ) : (
        <section aria-label="top genres ranking" className="flex flex-col">
          <div className="pb-2 border-b border-ink-black flex flex-wrap items-baseline justify-between gap-2">
            <span className="mono-label text-ink-black">WEIGHTED GENRE RANKING</span>
            <span className="mono-label text-graphite-ink">
              DERIVED FROM {genres.artistSampleSize} TOP ARTISTS · {genres.items.length} GENRES
            </span>
          </div>

          <ol className="divide-y divide-steel-gray border-b border-steel-gray">
            {genres.items.map((item, idx) => {
              const barPct = Math.max(4, Math.round((item.weight / maxGenreWeight) * 100));
              return (
                <li
                  key={item.genre}
                  className="py-[14px] px-1 grid grid-cols-[36px_minmax(0,1fr)] md:grid-cols-[44px_220px_minmax(0,1fr)_96px] gap-x-[15px] gap-y-2 items-center hover:bg-surface-white/70 transition-colors duration-[120ms] ease-linear"
                >
                  <span className="mono-label text-graphite-ink text-right">
                    {formatRank(idx + 1)}
                  </span>

                  <div className="min-w-0">
                    <p className="text-[15px] leading-[1.3] font-medium text-ink-black truncate">
                      {item.genre}
                    </p>
                    <p className="mono-label text-[11px] text-graphite-ink mt-0.5">
                      {item.count} {item.count === 1 ? 'ARTIST' : 'ARTISTS'} · {item.sharePercent}%
                      SHARE
                    </p>
                  </div>

                  {/* Proportional hairline bar + contributing artists */}
                  <div className="col-start-2 md:col-start-3 flex flex-col gap-1.5 min-w-0">
                    <div className="w-full h-[6px] bg-steel-gray relative">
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

                  <span className="hidden md:block mono-label text-ink-black text-right">
                    {item.sharePercent}%
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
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

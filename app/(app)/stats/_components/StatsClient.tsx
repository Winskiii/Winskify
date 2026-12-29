'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, humanizeApiError } from '@/lib/query/api';
import {
  TIME_RANGE_OPTIONS,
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
import { WarningNotice } from '@/components/ui/WarningTriangle';
import type {
  ArtistDto,
  PaginatedResponse,
  SnapshotDeltaDto,
  TimeRange,
  TrackDto,
} from '@/lib/types/spotify-dto';

type TopType = 'tracks' | 'artists';

type TopResponse<T> = PaginatedResponse<T> & {
  deltas?: Record<string, SnapshotDeltaDto>;
};

export interface StatsClientProps {
  initialType: TopType;
  initialRange: TimeRange;
  initialTracks: TrackDto[];
  initialArtists: ArtistDto[];
  initialDeltas?: Record<string, SnapshotDeltaDto>;
  initialHasMore: boolean;
  initialError?: string | null;
}

const INITIAL_LIMIT = 24;
const MAX_ITEMS = 50;

export function StatsClient({
  initialType,
  initialRange,
  initialTracks,
  initialArtists,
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
  const [deltas, setDeltas] = useState<Record<string, SnapshotDeltaDto> | undefined>(
    initialDeltas
  );
  const [hasMore, setHasMore] = useState<boolean>(initialHasMore);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  useEffect(() => {
    setType(initialType);
    setRange(initialRange);
    setTracks(initialTracks);
    setArtists(initialArtists);
    setDeltas(initialDeltas);
    setHasMore(initialHasMore);
    setError(initialError);
  }, [
    initialType,
    initialRange,
    initialTracks,
    initialArtists,
    initialDeltas,
    initialHasMore,
    initialError,
  ]);

  const fetchTop = useCallback(
    async (nextType: TopType, nextRange: TimeRange, offset: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const limit = append ? Math.min(26, MAX_ITEMS - offset) : INITIAL_LIMIT;
        const params = new URLSearchParams({
          type: nextType,
          range: nextRange,
          offset: String(offset),
          limit: String(limit),
        });

        if (nextType === 'tracks') {
          const res = await apiFetch<TopResponse<TrackDto>>(`/api/top?${params.toString()}`);
          setTracks((prev) => (append ? [...prev, ...res.items] : res.items));
          setDeltas((prev) =>
            append && prev && res.deltas ? { ...prev, ...res.deltas } : res.deltas
          );
          const nextCount = (append ? offset : 0) + res.items.length;
          setHasMore(res.hasMore && nextCount < MAX_ITEMS);
        } else {
          const res = await apiFetch<TopResponse<ArtistDto>>(`/api/top?${params.toString()}`);
          setArtists((prev) => (append ? [...prev, ...res.items] : res.items));
          setDeltas((prev) =>
            append && prev && res.deltas ? { ...prev, ...res.deltas } : res.deltas
          );
          const nextCount = (append ? offset : 0) + res.items.length;
          setHasMore(res.hasMore && nextCount < MAX_ITEMS);
        }
      } catch (err) {
        setError(humanizeApiError(err));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  const syncUrlAndLoad = (nextType: TopType, nextRange: TimeRange) => {
    setType(nextType);
    setRange(nextRange);
    const params = new URLSearchParams({ type: nextType, range: nextRange });
    router.replace(`/stats?${params.toString()}`, { scroll: false });
    void fetchTop(nextType, nextRange, 0, false);
  };

  const currentCount = type === 'tracks' ? tracks.length : artists.length;
  const canLoadMore = hasMore && currentCount < MAX_ITEMS;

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

      {/* 3-col catalogue grid */}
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
      ) : (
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

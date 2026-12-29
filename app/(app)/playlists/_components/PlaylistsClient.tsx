'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { apiFetch, humanizeApiError } from '@/lib/query/api';
import { getBestImageUrl } from '@/lib/query/format';
import { usePlayerAction, usePlayerRuntime } from '@/lib/query/usePlayerState';
import { CatalogGrid } from '@/components/catalog/CatalogGrid';
import { GridCard } from '@/components/catalog/GridCard';
import { SpotifyAttribution } from '@/components/chrome/SpotifyAttribution';
import { ItemActionMenu } from '@/components/menus/ItemActionMenu';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Segmented } from '@/components/ui/Segmented';
import { WarningNotice } from '@/components/ui/WarningTriangle';
import type { PaginatedResponse, PlaylistSummaryDto } from '@/lib/types/spotify-dto';

type PlaylistFilter = 'all' | 'mine' | 'collaborative';

export interface PlaylistsClientProps {
  initialItems: PlaylistSummaryDto[];
  initialTotal: number;
  initialHasMore: boolean;
  currentSpotifyUserId: string;
  initialError?: string | null;
}

export function PlaylistsClient({
  initialItems,
  initialTotal,
  initialHasMore,
  currentSpotifyUserId,
  initialError = null,
}: PlaylistsClientProps) {
  const { isPremium } = usePlayerRuntime();
  const { mutatePlayerAction } = usePlayerAction();

  const [items, setItems] = useState<PlaylistSummaryDto[]>(initialItems);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [filter, setFilter] = useState<PlaylistFilter>('all');
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const filtered = useMemo(() => {
    if (filter === 'mine') {
      return items.filter((p) => p.owner.id === currentSpotifyUserId);
    }
    if (filter === 'collaborative') {
      return items.filter((p) => p.collaborative);
    }
    return items;
  }, [items, filter, currentSpotifyUserId]);

  const handleLoadMore = async () => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        offset: String(items.length),
        limit: '50',
      });
      const res = await apiFetch<PaginatedResponse<PlaylistSummaryDto>>(
        `/api/playlists?${params.toString()}`
      );
      setItems((prev) => [...prev, ...res.items]);
      setHasMore(res.hasMore);
    } catch (err) {
      setError(humanizeApiError(err));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[33px] flex flex-col gap-[33px]">
      <div className="flex flex-wrap items-baseline justify-between gap-[15px]">
        <div className="flex flex-col gap-1">
          <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">playlists</h1>
          <p className="mono-label text-graphite-ink">{initialTotal} TOTAL</p>
        </div>
        <SpotifyAttribution surface="canvas" showText />
      </div>

      {/* Ruled filter + new playlist bar */}
      <div className="border-t border-b border-ink-black py-[15px] flex flex-wrap items-center justify-between gap-[15px]">
        <Segmented
          ariaLabel="filter playlists"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'all' },
            { value: 'mine', label: 'mine' },
            { value: 'collaborative', label: 'collaborative' },
          ]}
        />

        <Link
          href="/playlists/new"
          className="inline-flex items-center gap-2 px-4 py-2 min-h-[33px] bg-ink-black text-canvas-mist text-[13px] leading-[1.5] font-light hover:bg-carbon"
        >
          <Icon name="plus" size={14} />
          <span>new playlist</span>
        </Link>
      </div>

      {error ? <WarningNotice message={error} /> : null}

      <CatalogGrid
        columns={3}
        emptyMessage={
          filter === 'collaborative'
            ? 'no collaborative playlists found.'
            : filter === 'mine'
              ? 'you have not created any playlists yet.'
              : 'no playlists found.'
        }
      >
        {filtered.map((playlist) => {
          const visibility = playlist.collaborative
            ? 'collaborative'
            : playlist.isPublic === true
              ? 'public'
              : 'private';
          return (
            <GridCard
              key={playlist.id}
              title={playlist.name}
              subtitle={`${playlist.totalTracks} tracks · ${visibility}`}
              imageUrl={getBestImageUrl(playlist.images, 400)}
              href={`/playlists/${playlist.id}`}
              spotifyUrl={playlist.spotifyUrl}
              onPlay={
                isPremium
                  ? () =>
                      mutatePlayerAction({
                        action: 'play',
                        contextUri: playlist.uri,
                      })
                  : undefined
              }
              actionMenu={
                <ItemActionMenu
                  itemType="playlist"
                  id={playlist.id}
                  name={playlist.name}
                  uri={playlist.uri}
                  spotifyUrl={playlist.spotifyUrl}
                />
              }
            />
          );
        })}
      </CatalogGrid>

      {hasMore ? (
        <div className="pt-[15px] border-t border-steel-gray flex justify-end">
          <Button
            variant="secondary"
            disabled={loadingMore}
            onClick={() => void handleLoadMore()}
          >
            {loadingMore ? 'loading…' : 'load more'}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

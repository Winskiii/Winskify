'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { apiFetch, humanizeApiError } from '@/lib/query/api';
import {
  usePlayerAction,
  usePlayerRuntime,
  usePlayerState,
} from '@/lib/query/usePlayerState';
import { useToggleSaved } from '@/lib/query/useSaved';
import { useSavedMap } from '@/app/(app)/_components/useSavedMap';
import { TrackList } from '@/components/catalog/TrackList';
import { SpotifyAttribution } from '@/components/chrome/SpotifyAttribution';
import { ItemActionMenu } from '@/components/menus/ItemActionMenu';
import { Button } from '@/components/ui/Button';
import { WarningNotice } from '@/components/ui/WarningTriangle';
import type {
  PaginatedResponse,
  PlaybackContextDto,
  RecentPlayDto,
} from '@/lib/types/spotify-dto';

export interface RecentClientProps {
  initialItems: RecentPlayDto[];
  initialCursor: string | null;
  initialHasMore: boolean;
  initialError?: string | null;
}

function resolveContextHref(context: PlaybackContextDto | null): string | null {
  if (!context?.uri) return null;
  const parts = context.uri.split(':');
  if (parts.length !== 3 || parts[0] !== 'spotify') return null;
  const [, kind, id] = parts;
  if (!id || !/^[0-9A-Za-z]{22}$/.test(id)) return null;
  switch (kind) {
    case 'playlist':
      return `/playlists/${id}`;
    case 'album':
      return `/album/${id}`;
    case 'artist':
      return `/artist/${id}`;
    case 'show':
      return `/show/${id}`;
    case 'audiobook':
      return `/audiobook/${id}`;
    default:
      return null;
  }
}

export function RecentClient({
  initialItems,
  initialCursor,
  initialHasMore,
  initialError = null,
}: RecentClientProps) {
  const { isPremium } = usePlayerRuntime();
  const { data: playerState } = usePlayerState();
  const { mutatePlayerAction } = usePlayerAction();
  const { toggleSaved } = useToggleSaved();

  const [items, setItems] = useState<RecentPlayDto[]>(initialItems);
  const [cursor, setCursor] = useState<string | null>(initialCursor);
  const [hasMore, setHasMore] = useState<boolean>(initialHasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const trackUris = useMemo(
    () => items.map((entry) => entry.track.uri),
    [items]
  );
  const savedMap = useSavedMap(trackUris);

  const handleLoadOlder = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const params = new URLSearchParams({ before: cursor, limit: '50' });
      const res = await apiFetch<PaginatedResponse<RecentPlayDto>>(
        `/api/recent?${params.toString()}`
      );
      setItems((prev) => [...prev, ...res.items]);
      setCursor(res.nextCursor ?? null);
      setHasMore(res.hasMore && Boolean(res.nextCursor));
    } catch (err) {
      setError(humanizeApiError(err));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[33px] flex flex-col gap-[33px]">
      <div className="flex flex-wrap items-baseline justify-between gap-[15px] border-b border-ink-black pb-[15px]">
        <div className="flex flex-col gap-1">
          <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">recent</h1>
          <p className="mono-label text-graphite-ink">
            LAST {items.length} PLAYS · GROUPED BY LOCAL DAY
          </p>
        </div>
        <SpotifyAttribution surface="canvas" showText />
      </div>

      {error ? <WarningNotice message={error} /> : null}

      <TrackList
        groupByDay
        currentTrackUri={playerState?.item?.uri ?? null}
        emptyMessage="no recently played tracks."
        items={items.map((entry, idx) => {
          const isSaved = Boolean(savedMap[entry.track.uri]);
          const ctxHref = resolveContextHref(entry.context);
          return {
            key: `${entry.track.id}-${entry.playedAt}-${idx}`,
            track: entry.track,
            timestampIso: entry.playedAt,
            isSaved,
            onToggleSave: () =>
              toggleSaved({
                uri: entry.track.uri,
                currentlySaved: isSaved,
                label: entry.track.name,
              }),
            onPlay: isPremium
              ? () => mutatePlayerAction({ action: 'play', uris: [entry.track.uri] })
              : undefined,
            actionMenu: (
              <div className="inline-flex items-center gap-2">
                {ctxHref && entry.context ? (
                  <Link
                    href={ctxHref}
                    title={`from ${entry.context.type}`}
                    className="hidden xl:inline-block mono-label text-link hover:underline underline-offset-4 max-w-[96px] truncate"
                  >
                    {entry.context.type}
                  </Link>
                ) : null}
                <ItemActionMenu
                  itemType="track"
                  id={entry.track.id}
                  name={entry.track.name}
                  uri={entry.track.uri}
                  spotifyUrl={entry.track.spotifyUrl}
                />
              </div>
            ),
          };
        })}
      />

      {hasMore && cursor ? (
        <div className="pt-[15px] flex justify-end">
          <Button
            variant="secondary"
            disabled={loadingMore}
            onClick={() => void handleLoadOlder()}
          >
            {loadingMore ? 'loading…' : 'load older plays'}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

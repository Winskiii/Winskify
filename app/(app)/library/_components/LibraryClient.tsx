'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ApiClientError, apiFetch, humanizeApiError } from '@/lib/query/api';
import {
  formatDuration,
  getArtistNames,
  getBestImageUrl,
} from '@/lib/query/format';
import {
  usePlayerAction,
  usePlayerRuntime,
  usePlayerState,
} from '@/lib/query/usePlayerState';
import { useToggleSaved } from '@/lib/query/useSaved';
import { CatalogGrid } from '@/components/catalog/CatalogGrid';
import { GridCard } from '@/components/catalog/GridCard';
import { TrackList } from '@/components/catalog/TrackList';
import {
  OpenInSpotifyLink,
  SpotifyAttribution,
} from '@/components/chrome/SpotifyAttribution';
import { ItemActionMenu } from '@/components/menus/ItemActionMenu';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Segmented } from '@/components/ui/Segmented';
import { Skeleton, SkeletonTrackRow } from '@/components/ui/Skeleton';
import { WarningNotice } from '@/components/ui/WarningTriangle';
import type {
  AlbumDto,
  ArtistDto,
  AudiobookDto,
  CapabilityMap,
  EpisodeDto,
  PaginatedResponse,
  ShowDto,
  TrackDto,
} from '@/lib/types/spotify-dto';

export type LibraryTab =
  | 'tracks'
  | 'albums'
  | 'artists'
  | 'shows'
  | 'episodes'
  | 'audiobooks';

export interface LibraryClientProps {
  initialTab: LibraryTab;
  capabilities: CapabilityMap;
}

const PAGE_LIMIT = 24;

export function LibraryClient({ initialTab, capabilities }: LibraryClientProps) {
  const router = useRouter();
  const { isPremium } = usePlayerRuntime();
  const { data: playerState } = usePlayerState();
  const { mutatePlayerAction } = usePlayerAction();
  const { toggleSaved } = useToggleSaved();

  const [tab, setTab] = useState<LibraryTab>(initialTab);
  const [fadingUris, setFadingUris] = useState<Record<string, boolean>>({});
  const [removedUris, setRemovedUris] = useState<Record<string, boolean>>({});
  const removalTimersRef = useRef<Record<string, number>>({});
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const timers = removalTimersRef.current;
    return () => {
      Object.values(timers).forEach((timerId) => window.clearTimeout(timerId));
    };
  }, []);

  const tabForbidden =
    (tab === 'artists' && capabilities.followArtists === 'forbidden') ||
    (tab === 'episodes' && capabilities.episodes === 'forbidden') ||
    (tab === 'audiobooks' && capabilities.audiobooks === 'forbidden');

  const query = useInfiniteQuery<
    PaginatedResponse<
      TrackDto | AlbumDto | ArtistDto | ShowDto | EpisodeDto | AudiobookDto
    >,
    Error
  >({
    queryKey: ['library', 'tab', tab],
    initialPageParam: tab === 'artists' ? (null as string | null) : 0,
    enabled: !tabForbidden,
    queryFn: async ({ pageParam }) => {
      if (tab === 'artists') {
        const params = new URLSearchParams({ limit: String(PAGE_LIMIT) });
        if (typeof pageParam === 'string' && pageParam) {
          params.set('after', pageParam);
        }
        return apiFetch<PaginatedResponse<ArtistDto>>(
          `/api/following/artists?${params.toString()}`
        );
      }
      const offset = typeof pageParam === 'number' ? pageParam : 0;
      const params = new URLSearchParams({
        offset: String(offset),
        limit: String(PAGE_LIMIT),
      });
      return apiFetch<
        PaginatedResponse<TrackDto | AlbumDto | ShowDto | EpisodeDto | AudiobookDto>
      >(`/api/library/${tab}?${params.toString()}`);
    },
    getNextPageParam: (lastPage) => {
      if (!lastPage.hasMore) return undefined;
      if (tab === 'artists') {
        return lastPage.nextCursor ?? undefined;
      }
      const nextOffset = (lastPage.offset ?? 0) + lastPage.items.length;
      if (lastPage.total !== undefined && nextOffset >= lastPage.total) {
        return undefined;
      }
      return nextOffset;
    },
    staleTime: 30_000,
  });

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;

  // Infinite scroll via IntersectionObserver
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasNextPage || isFetchingNextPage || tabForbidden) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void fetchNextPage();
        }
      },
      { rootMargin: '300px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, tabForbidden, tab]);

  const handleTabChange = (nextTab: LibraryTab) => {
    setTab(nextTab);
    router.replace(`/library?tab=${nextTab}`, { scroll: false });
  };

  const handleRemoveSavedTrack = useCallback(
    (track: TrackDto) => {
      const uri = track.uri;
      if (fadingUris[uri]) return;

      setFadingUris((prev) => ({ ...prev, [uri]: true }));
      toggleSaved({ uri, currentlySaved: true, label: track.name });

      const timerId = window.setTimeout(() => {
        setFadingUris((prev) => {
          const next = { ...prev };
          delete next[uri];
          return next;
        });
        setRemovedUris((prev) => ({ ...prev, [uri]: true }));
        delete removalTimersRef.current[uri];
      }, 5_000);
      removalTimersRef.current[uri] = timerId;
    },
    [fadingUris, toggleSaved]
  );

  const handleUndoTrackRemove = useCallback(
    (track: TrackDto) => {
      const uri = track.uri;
      const timerId = removalTimersRef.current[uri];
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
        delete removalTimersRef.current[uri];
      }
      setFadingUris((prev) => {
        const next = { ...prev };
        delete next[uri];
        return next;
      });
      setRemovedUris((prev) => {
        const next = { ...prev };
        delete next[uri];
        return next;
      });
      toggleSaved({ uri, currentlySaved: false, label: track.name });
    },
    [toggleSaved]
  );

  const allItems = useMemo(
    () => query.data?.pages.flatMap((page) => page.items) ?? [],
    [query.data]
  );

  const isTierForbiddenError =
    query.error instanceof ApiClientError && query.error.code === 'forbidden_tier';

  const tabOptions: ReadonlyArray<{
    value: LibraryTab;
    label: string;
    disabled?: boolean;
  }> = [
    { value: 'tracks', label: 'tracks' },
    { value: 'albums', label: 'albums' },
    {
      value: 'artists',
      label: 'artists',
      disabled: capabilities.followArtists === 'forbidden',
    },
    { value: 'shows', label: 'shows' },
    {
      value: 'episodes',
      label: 'episodes',
      disabled: capabilities.episodes === 'forbidden',
    },
    {
      value: 'audiobooks',
      label: 'audiobooks',
      disabled: capabilities.audiobooks === 'forbidden',
    },
  ];

  return (
    <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[33px] flex flex-col gap-[33px]">
      <div className="flex flex-wrap items-baseline justify-between gap-[15px]">
        <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">library</h1>
        <SpotifyAttribution surface="canvas" showText />
      </div>

      {/* Ruled tab bar */}
      <div className="border-t border-b border-ink-black py-[15px] overflow-x-auto">
        <Segmented
          ariaLabel="library sections"
          value={tab}
          onChange={handleTabChange}
          options={tabOptions}
        />
      </div>

      {tabForbidden || isTierForbiddenError ? (
        <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink py-[33px] border-b border-steel-gray">
          not available on this api tier.
        </p>
      ) : query.isError ? (
        <WarningNotice message={humanizeApiError(query.error)} />
      ) : tab === 'tracks' ? (
        <TrackList
          loading={query.isLoading}
          skeletonCount={10}
          currentTrackUri={playerState?.item?.uri ?? null}
          emptyMessage="no saved tracks yet."
          items={(allItems as TrackDto[])
            .filter((t) => !removedUris[t.uri])
            .map((track, idx, visibleTracks) => {
              const isFading = Boolean(fadingUris[track.uri]);
              return {
                key: `${track.id}-${idx}`,
                track,
                isSaved: !isFading,
                faded: isFading,
                undoAction: isFading
                  ? {
                      label: 'undo',
                      onClick: () => handleUndoTrackRemove(track),
                    }
                  : undefined,
                onToggleSave: () => {
                  if (isFading) {
                    handleUndoTrackRemove(track);
                  } else {
                    handleRemoveSavedTrack(track);
                  }
                },
                onPlay: isPremium
                  ? () => {
                      const playableUris = visibleTracks
                        .slice(idx, idx + 50)
                        .filter((item) => !item.isLocal)
                        .map((item) => item.uri);
                      if (playableUris.length === 0) return;
                      mutatePlayerAction({
                        action: 'play',
                        uris: playableUris,
                      });
                    }
                  : undefined,
                actionMenu: (
                  <ItemActionMenu
                    itemType="track"
                    id={track.id}
                    name={track.name}
                    uri={track.uri}
                    spotifyUrl={track.spotifyUrl}
                  />
                ),
              };
            })}
        />
      ) : tab === 'albums' ? (
        <CatalogGrid
          columns={3}
          loading={query.isLoading}
          skeletonCount={9}
          emptyMessage="no saved albums yet."
        >
          {(allItems as AlbumDto[]).map((album) => (
            <GridCard
              key={album.id}
              title={album.name}
              subtitle={`${getArtistNames(album.artists)}${album.releaseDate ? ` · ${album.releaseDate.slice(0, 4)}` : ''}`}
              imageUrl={getBestImageUrl(album.images, 400)}
              href={`/album/${album.id}`}
              spotifyUrl={album.spotifyUrl}
              onPlay={
                isPremium
                  ? () =>
                      mutatePlayerAction({
                        action: 'play',
                        contextUri: album.uri,
                      })
                  : undefined
              }
              actionMenu={
                <ItemActionMenu
                  itemType="album"
                  id={album.id}
                  name={album.name}
                  uri={album.uri}
                  spotifyUrl={album.spotifyUrl}
                />
              }
            />
          ))}
        </CatalogGrid>
      ) : tab === 'artists' ? (
        <CatalogGrid
          columns={3}
          loading={query.isLoading}
          skeletonCount={9}
          emptyMessage="no followed artists yet."
        >
          {(allItems as ArtistDto[]).map((artist) => (
            <GridCard
              key={artist.id}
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
                  initialFollowing
                />
              }
            />
          ))}
        </CatalogGrid>
      ) : tab === 'shows' ? (
        <CatalogGrid
          columns={3}
          loading={query.isLoading}
          skeletonCount={9}
          emptyMessage="no saved shows yet."
        >
          {(allItems as ShowDto[]).map((show) => (
            <GridCard
              key={show.id}
              title={show.name}
              subtitle={show.publisher}
              imageUrl={getBestImageUrl(show.images, 400)}
              href={`/show/${show.id}`}
              spotifyUrl={show.spotifyUrl}
              onPlay={
                isPremium
                  ? () =>
                      mutatePlayerAction({
                        action: 'play',
                        contextUri: show.uri,
                      })
                  : undefined
              }
              actionMenu={
                <ItemActionMenu
                  itemType="show"
                  id={show.id}
                  name={show.name}
                  uri={show.uri}
                  spotifyUrl={show.spotifyUrl}
                />
              }
            />
          ))}
        </CatalogGrid>
      ) : tab === 'episodes' ? (
        query.isLoading ? (
          <div className="border-t border-steel-gray">
            {Array.from({ length: 6 }).map((_, idx) => (
              <SkeletonTrackRow key={idx} />
            ))}
          </div>
        ) : allItems.length === 0 ? (
          <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink py-[22px] border-t border-b border-steel-gray">
            no saved episodes yet.
          </p>
        ) : (
          <ul className="border-t border-ink-black divide-y divide-steel-gray">
            {(allItems as EpisodeDto[]).map((ep) => {
              const artwork = getBestImageUrl(
                ep.images.length > 0 ? ep.images : ep.show?.images,
                160
              );
              const resumePos = ep.resumePoint?.resumePositionMs ?? 0;
              const progressPct =
                ep.durationMs > 0
                  ? Math.min(
                      100,
                      ep.resumePoint?.fullyPlayed
                        ? 100
                        : Math.round((resumePos / ep.durationMs) * 100)
                    )
                  : 0;

              return (
                <li
                  key={ep.id}
                  className="py-[15px] flex flex-col sm:flex-row sm:items-center gap-[15px]"
                >
                  <div className="w-[56px] h-[56px] bg-surface-white border border-steel-gray shrink-0 overflow-hidden relative">
                    {artwork ? (
                      <Image
                        src={artwork}
                        alt={ep.name}
                        width={56}
                        height={56}
                        className="w-[56px] h-[56px] object-cover block"
                      />
                    ) : null}
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <p className="text-[13px] leading-[1.5] font-light text-ink-black truncate">
                        {ep.name}
                      </p>
                      {ep.explicit ? (
                        <span className="inline-flex items-center justify-center w-[13px] h-[13px] border border-ink-black text-[9px] leading-none font-light shrink-0">
                          E
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink truncate">
                      {ep.show ? (
                        <Link
                          href={`/show/${ep.show.id}`}
                          className="hover:text-ink-black hover:underline underline-offset-4"
                        >
                          {ep.show.name}
                        </Link>
                      ) : null}
                      {ep.releaseDate ? ` · ${ep.releaseDate}` : ''} ·{' '}
                      {formatDuration(ep.durationMs)}
                    </p>

                    {/* 1px resume hairline */}
                    <div className="w-full max-w-[320px] flex items-center gap-3">
                      <div className="flex-1 h-[1px] bg-steel-gray relative">
                        <div
                          className="absolute left-0 top-0 h-[1px] bg-ink-black"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <span className="mono-label text-graphite-ink">
                        {ep.resumePoint?.fullyPlayed
                          ? 'PLAYED'
                          : resumePos > 0
                            ? `${formatDuration(resumePos)} / ${formatDuration(ep.durationMs)}`
                            : formatDuration(ep.durationMs)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-[15px] shrink-0">
                    {isPremium ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          mutatePlayerAction({
                            action: 'play',
                            uris: [ep.uri],
                            positionMs: ep.resumePoint?.fullyPlayed ? 0 : resumePos,
                          })
                        }
                      >
                        <Icon name="play" size={12} filled />
                        <span>{resumePos > 0 && !ep.resumePoint?.fullyPlayed ? 'resume' : 'play'}</span>
                      </Button>
                    ) : null}
                    <OpenInSpotifyLink url={ep.spotifyUrl} compact />
                    <ItemActionMenu
                      itemType="episode"
                      id={ep.id}
                      name={ep.name}
                      uri={ep.uri}
                      spotifyUrl={ep.spotifyUrl}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )
      ) : query.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-[22px]">
          <Skeleton className="h-[140px] w-full" />
          <Skeleton className="h-[140px] w-full" />
        </div>
      ) : allItems.length === 0 ? (
        <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink py-[22px] border-t border-b border-steel-gray">
          no saved audiobooks yet.
        </p>
      ) : (
        <ul className="border-t border-ink-black divide-y divide-steel-gray">
          {(allItems as AudiobookDto[]).map((book) => {
            const artwork = getBestImageUrl(book.images, 200);
            const chapters = book.chapters?.items ?? [];
            const activeChapter =
              chapters.find(
                (ch) =>
                  ch.resumePoint &&
                  !ch.resumePoint.fullyPlayed &&
                  ch.resumePoint.resumePositionMs > 0
              ) ?? chapters[0];
            const resumePos = activeChapter?.resumePoint?.resumePositionMs ?? 0;
            const totalDuration = activeChapter?.durationMs ?? 0;
            const progressPct =
              totalDuration > 0
                ? Math.min(100, Math.round((resumePos / totalDuration) * 100))
                : 0;

            return (
              <li
                key={book.id}
                className="py-[15px] flex flex-col sm:flex-row sm:items-center gap-[15px]"
              >
                <Link
                  href={`/audiobook/${book.id}`}
                  className="w-[72px] h-[72px] bg-surface-white border border-steel-gray shrink-0 overflow-hidden block relative"
                >
                  {artwork ? (
                    <Image
                      src={artwork}
                      alt={book.name}
                      width={72}
                      height={72}
                      className="w-[72px] h-[72px] object-cover block"
                    />
                  ) : null}
                </Link>

                <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                  <Link
                    href={`/audiobook/${book.id}`}
                    className="text-[13px] leading-[1.5] font-light text-ink-black hover:underline underline-offset-4 truncate"
                  >
                    {book.name}
                  </Link>
                  <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink truncate">
                    {book.authors.join(', ') || book.publisher} · {book.totalChapters} chapters
                  </p>

                  {/* 1px resume hairline */}
                  <div className="w-full max-w-[320px] flex items-center gap-3">
                    <div className="flex-1 h-[1px] bg-steel-gray relative">
                      <div
                        className="absolute left-0 top-0 h-[1px] bg-ink-black"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <span className="mono-label text-graphite-ink">
                      {resumePos > 0 ? `${progressPct}%` : `${book.totalChapters} CH`}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-[15px] shrink-0">
                  {isPremium ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        mutatePlayerAction({
                          action: 'play',
                          contextUri: book.uri,
                          positionMs: resumePos > 0 ? resumePos : undefined,
                        })
                      }
                    >
                      <Icon name="play" size={12} filled />
                      <span>resume</span>
                    </Button>
                  ) : null}
                  <OpenInSpotifyLink url={book.spotifyUrl} compact />
                  <ItemActionMenu
                    itemType="audiobook"
                    id={book.id}
                    name={book.name}
                    uri={book.uri}
                    spotifyUrl={book.spotifyUrl}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Infinite scroll sentinel */}
      <div ref={sentinelRef} className="h-[1px] w-full" aria-hidden="true" />
      {isFetchingNextPage ? (
        <div className="py-[15px] flex items-center justify-center">
          <span className="mono-label text-graphite-ink">LOADING MORE…</span>
        </div>
      ) : null}
    </div>
  );
}

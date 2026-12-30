'use client';

import { useCallback, useMemo, useState, type DragEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ApiClientError, apiFetch, humanizeApiError } from '@/lib/query/api';
import {
  formatTotalDuration,
  getBestImageUrl,
} from '@/lib/query/format';
import {
  DEFAULT_TRACK_SORT,
  sortTrackItems,
  toggleTrackSort,
  type TrackSortField,
  type TrackSortState,
} from '@/lib/query/sort-tracks';
import {
  usePlayerAction,
  usePlayerRuntime,
  usePlayerState,
  useSmartShuffle,
} from '@/lib/query/usePlayerState';
import { useFollowTarget, useToggleSaved } from '@/lib/query/useSaved';
import { useToast } from '@/lib/query/useToast';
import { useSavedMap } from '@/app/(app)/_components/useSavedMap';
import { TrackList } from '@/components/catalog/TrackList';
import { TrackRow } from '@/components/catalog/TrackRow';
import {
  OpenInSpotifyLink,
  SpotifyAttribution,
} from '@/components/chrome/SpotifyAttribution';
import { ItemActionMenu } from '@/components/menus/ItemActionMenu';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { WarningNotice } from '@/components/ui/WarningTriangle';
import type {
  PlaylistDetailDto,
  PlaylistItemDto,
  TrackDto,
} from '@/lib/types/spotify-dto';

export interface PlaylistDetailClientProps {
  initialDetail: PlaylistDetailDto;
  decodedDescription: string;
  initialFollowing: boolean;
}

function extractTracks(entries: readonly PlaylistItemDto[]): Array<{
  entryIndex: number;
  track: TrackDto;
  isLocal: boolean;
  addedAt: string | null;
}> {
  const result: Array<{
    entryIndex: number;
    track: TrackDto;
    isLocal: boolean;
    addedAt: string | null;
  }> = [];
  entries.forEach((entry, idx) => {
    if (entry.track) {
      const isLocal = Boolean(entry.isLocal || entry.track.isLocal);
      result.push({
        entryIndex: idx,
        track: isLocal ? { ...entry.track, isLocal: true } : entry.track,
        isLocal,
        addedAt: entry.addedAt,
      });
    }
  });
  return result;
}

export function PlaylistDetailClient({
  initialDetail,
  decodedDescription,
  initialFollowing,
}: PlaylistDetailClientProps) {
  const { isPremium, isSdkActive, setDevicePickerOpen } = usePlayerRuntime();
  const { data: playerState } = usePlayerState();
  const { mutatePlayerAction, mutatePlayerActionAsync } = usePlayerAction();
  const { triggerSmartShuffle, isPending: smartShufflePending } = useSmartShuffle();
  const { toggleSaved } = useToggleSaved();
  const { following, toggleFollow, isPending: followPending } =
    useFollowTarget(initialFollowing);
  const { showToast } = useToast();

  const [detail, setDetail] = useState<PlaylistDetailDto>(initialDetail);
  const [items, setItems] = useState<PlaylistItemDto[]>(initialDetail.items.items);
  const [snapshotId, setSnapshotId] = useState<string>(initialDetail.snapshotId);
  const [hasMore, setHasMore] = useState<boolean>(initialDetail.items.hasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [sort, setSort] = useState<TrackSortState>(DEFAULT_TRACK_SORT);

  const trackEntries = useMemo(() => extractTracks(items), [items]);
  const displayedEntries = useMemo(() => {
    if (sort.field === 'default') return trackEntries;
    return sortTrackItems(trackEntries, sort, (entry) => ({
      title: entry.track.name,
      album: entry.track.album.name,
      timestampIso: entry.addedAt,
      durationMs: entry.track.durationMs,
    }));
  }, [sort, trackEntries]);
  const isSorted = sort.field !== 'default';
  const sortArrow = (field: TrackSortField) =>
    sort.field === field ? (sort.direction === 'asc' ? ' ↑' : ' ↓') : '';
  const trackUris = useMemo(
    () => trackEntries.filter((entry) => !entry.isLocal).map((entry) => entry.track.uri),
    [trackEntries]
  );
  const savedMap = useSavedMap(trackUris);

  const handlePlayEntry = useCallback(
    (entry: { entryIndex: number; isLocal: boolean; track: TrackDto }) => {
      if (!isPremium) return;
      if (entry.isLocal && isSdkActive) {
        showToast({
          message: 'local files only play on spotify desktop — switch device to play.',
          variant: 'warning',
          action: {
            label: 'devices',
            onClick: () => setDevicePickerOpen(true),
          },
        });
        return;
      }
      mutatePlayerAction({
        action: 'play',
        contextUri: detail.uri,
        offset: { position: entry.entryIndex },
      });
    },
    [detail.uri, isPremium, isSdkActive, mutatePlayerAction, setDevicePickerOpen, showToast]
  );

  const totalDurationMs = useMemo(
    () => trackEntries.reduce((acc, entry) => acc + (entry.track.durationMs || 0), 0),
    [trackEntries]
  );

  const refetchPlaylist = useCallback(async () => {
    try {
      const fresh = await apiFetch<PlaylistDetailDto>(
        `/api/playlists/${encodeURIComponent(detail.id)}?offset=0&limit=50`
      );
      setDetail(fresh);
      setItems(fresh.items.items);
      setSnapshotId(fresh.snapshotId);
      setHasMore(fresh.items.hasMore);
    } catch {
      // ignore secondary refresh error
    }
  }, [detail.id]);

  const handleLoadAll = async () => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      let nextOffset = items.length;
      let more = true;
      let pages = 0;
      const accumulated = [...items];
      let latestSnap = snapshotId;

      while (more && pages < 10) {
        const params = new URLSearchParams({
          offset: String(nextOffset),
          limit: '50',
        });
        const res = await apiFetch<PlaylistDetailDto>(
          `/api/playlists/${encodeURIComponent(detail.id)}?${params.toString()}`
        );
        if (res.items.items.length === 0) break;
        accumulated.push(...res.items.items);
        nextOffset = accumulated.length;
        latestSnap = res.snapshotId;
        more = res.items.hasMore;
        pages += 1;
      }

      setItems(accumulated);
      setSnapshotId(latestSnap);
      setHasMore(more);
    } catch (err) {
      setError(humanizeApiError(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const handleLoadMore = async () => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        offset: String(items.length),
        limit: '50',
      });
      const res = await apiFetch<PlaylistDetailDto>(
        `/api/playlists/${encodeURIComponent(detail.id)}?${params.toString()}`
      );
      setItems((prev) => [...prev, ...res.items.items]);
      setSnapshotId(res.snapshotId);
      setHasMore(res.items.hasMore);
    } catch (err) {
      setError(humanizeApiError(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const handleReorder = useCallback(
    async (fromTrackIdx: number, toTrackIdx: number) => {
      if (!detail.canEdit || fromTrackIdx === toTrackIdx || mutating) return;
      const fromEntry = trackEntries[fromTrackIdx];
      const toEntry = trackEntries[toTrackIdx];
      if (!fromEntry || !toEntry) return;

      const rangeStart = fromEntry.entryIndex;
      const targetIndex = toEntry.entryIndex;
      const insertBefore = targetIndex > rangeStart ? targetIndex + 1 : targetIndex;

      // Optimistic local reorder
      const previousItems = items;
      const reordered = [...items];
      const [moved] = reordered.splice(rangeStart, 1);
      if (!moved) return;
      reordered.splice(targetIndex, 0, moved);
      setItems(reordered);

      setMutating(true);
      setError(null);
      try {
        const res = await apiFetch<{ snapshotId: string }>(
          `/api/playlists/${encodeURIComponent(detail.id)}/items`,
          {
            method: 'PUT',
            body: JSON.stringify({
              rangeStart,
              insertBefore,
              rangeLength: 1,
              snapshotId: snapshotId || undefined,
            }),
          }
        );
        if (res?.snapshotId) {
          setSnapshotId(res.snapshotId);
        }
        showToast('order updated');
      } catch (err) {
        setItems(previousItems);
        if (err instanceof ApiClientError && err.code === 'conflict') {
          showToast({ message: 'playlist changed elsewhere. refreshed.', variant: 'warning' });
          void refetchPlaylist();
        } else {
          const msg = humanizeApiError(err);
          setError(msg);
          showToast({ message: msg, variant: 'warning' });
        }
      } finally {
        setMutating(false);
      }
    },
    [detail.canEdit, detail.id, items, mutating, refetchPlaylist, showToast, snapshotId, trackEntries]
  );

  const handleRemoveTrack = useCallback(
    async (track: TrackDto, entryIndex: number) => {
      if (!detail.canEdit || mutating) return;

      const previousItems = items;
      setItems((prev) => prev.filter((_, idx) => idx !== entryIndex));
      setMutating(true);
      setError(null);

      try {
        const res = await apiFetch<{ snapshotId: string }>(
          `/api/playlists/${encodeURIComponent(detail.id)}/items`,
          {
            method: 'DELETE',
            body: JSON.stringify({
              uris: [track.uri],
              snapshotId: snapshotId || undefined,
            }),
          }
        );
        if (res?.snapshotId) {
          setSnapshotId(res.snapshotId);
        }
        setDetail((prev) => ({
          ...prev,
          totalTracks: Math.max(0, prev.totalTracks - 1),
        }));
        showToast(`removed ${track.name}`);
      } catch (err) {
        setItems(previousItems);
        if (err instanceof ApiClientError && err.code === 'conflict') {
          showToast({ message: 'playlist changed elsewhere. refreshed.', variant: 'warning' });
          void refetchPlaylist();
        } else {
          const msg = humanizeApiError(err);
          setError(msg);
          showToast({ message: msg, variant: 'warning' });
        }
      } finally {
        setMutating(false);
      }
    },
    [detail.canEdit, detail.id, items, mutating, refetchPlaylist, showToast, snapshotId]
  );

  const handlePlayAll = () => {
    if (!isPremium) return;
    mutatePlayerAction({ action: 'play', contextUri: detail.uri });
  };

  const handleShufflePlay = async () => {
    if (!isPremium) return;
    try {
      await mutatePlayerActionAsync({ action: 'shuffle', state: true });
      mutatePlayerAction({ action: 'play', contextUri: detail.uri });
    } catch {
      // Error toast handled by usePlayerAction
    }
  };

  const visibilityLabel = detail.collaborative
    ? 'COLLABORATIVE'
    : detail.isPublic === true
      ? 'PUBLIC'
      : 'PRIVATE';
  const coverUrl = getBestImageUrl(detail.images, 480);

  return (
    <div className="w-full flex flex-col">
      {/* Full-bleed Carbon Header Band */}
      <section
        data-surface="carbon"
        className="w-full bg-carbon text-canvas-mist py-[33px] md:py-[66px]"
      >
        <div className="max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] grid grid-cols-1 md:grid-cols-[240px_1fr] gap-[33px] items-end">
          {/* Flush 240px square cover */}
          <div className="w-[240px] h-[240px] bg-carbon border border-canvas-mist/15 shrink-0 overflow-hidden relative">
            {coverUrl ? (
              <Image
                src={coverUrl}
                alt={detail.name}
                width={240}
                height={240}
                priority
                className="w-[240px] h-[240px] object-cover block"
              />
            ) : (
              <div
                className="w-full h-full flex items-center justify-center text-graphite"
                aria-hidden="true"
              >
                <Icon name="playlists" size={36} />
              </div>
            )}
          </div>

          <div className="flex flex-col items-start gap-[15px] min-w-0">
            <div className="w-full flex flex-wrap items-center justify-between gap-[15px]">
              <p className="mono-label text-graphite">PLAYLIST · {visibilityLabel}</p>
              <SpotifyAttribution surface="carbon" showText={false} />
            </div>

            <h1 className="text-[26px] sm:text-[40px] leading-[1.11] font-light text-canvas-mist break-words">
              {detail.name}
            </h1>

            {decodedDescription ? (
              <p className="text-[13px] leading-[1.5] font-thin text-graphite max-w-[640px] break-words">
                {decodedDescription}
              </p>
            ) : null}

            <p className="text-[13px] leading-[1.5] font-thin text-graphite">
              {detail.owner.displayName ?? detail.owner.id} · {detail.totalTracks} tracks
              {totalDurationMs > 0 ? ` · ${formatTotalDuration(totalDurationMs)}` : ''}
            </p>

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-[15px] pt-1">
              {isPremium ? (
                <>
                  <Button variant="on-dark" onClick={handlePlayAll}>
                    <Icon name="play" size={14} filled />
                    <span>play</span>
                  </Button>
                  <Button variant="on-dark-secondary" onClick={() => void handleShufflePlay()}>
                    <Icon name="shuffle" size={14} />
                    <span>shuffle</span>
                  </Button>
                  <Button
                    variant="on-dark-secondary"
                    disabled={smartShufflePending}
                    onClick={() =>
                      triggerSmartShuffle({ playlistId: detail.id, mode: 'balanced' })
                    }
                  >
                    <Icon name="sparkles" size={14} />
                    <span>{smartShufflePending ? 'shuffling…' : 'smart shuffle'}</span>
                  </Button>
                </>
              ) : null}

              <Button
                variant="on-dark-secondary"
                disabled={followPending}
                onClick={() => toggleFollow('playlist', detail.id)}
              >
                <span>{following ? 'following' : 'follow'}</span>
              </Button>

              {detail.canEdit ? (
                <Link
                  href={`/playlists/${detail.id}/edit`}
                  className="inline-flex items-center justify-center px-4 py-2 min-h-[33px] border border-canvas-mist text-canvas-mist text-[13px] leading-[1.5] font-light hover:bg-canvas-mist hover:text-carbon"
                >
                  edit
                </Link>
              ) : null}

              <OpenInSpotifyLink url={detail.spotifyUrl} surface="carbon" />
            </div>
          </div>
        </div>
      </section>

      {/* Ruled Track List */}
      <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[33px] flex flex-col gap-[22px]">
        <div className="flex flex-wrap items-center justify-between gap-[15px]">
          <Link
            href="/playlists"
            className="text-[13px] leading-[1.5] font-thin text-ink-black hover:underline underline-offset-4"
          >
            ← all playlists
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            {detail.canEdit ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSort({ field: 'added', direction: 'desc' })}
                  className={[
                    'px-2.5 py-1 rounded-[5px] mono-label text-[10px] border transition-colors cursor-pointer',
                    sort.field === 'added' && sort.direction === 'desc'
                      ? 'bg-ink-black text-canvas-mist border-ink-black'
                      : 'bg-surface-white text-graphite-ink border-steel-gray hover:text-ink-black',
                  ].join(' ')}
                >
                  newest added
                </button>
                <button
                  type="button"
                  onClick={() => setSort({ field: 'added', direction: 'asc' })}
                  className={[
                    'px-2.5 py-1 rounded-[5px] mono-label text-[10px] border transition-colors cursor-pointer',
                    sort.field === 'added' && sort.direction === 'asc'
                      ? 'bg-ink-black text-canvas-mist border-ink-black'
                      : 'bg-surface-white text-graphite-ink border-steel-gray hover:text-ink-black',
                  ].join(' ')}
                >
                  oldest added
                </button>
                {isSorted ? (
                  <button
                    type="button"
                    onClick={() => setSort(DEFAULT_TRACK_SORT)}
                    className="px-2.5 py-1 rounded-[5px] mono-label text-[10px] border border-amber bg-amber/15 text-ink-black hover:bg-amber/25 transition-colors cursor-pointer"
                  >
                    custom order ×
                  </button>
                ) : (
                  <span className="hidden sm:inline mono-label text-[10px] text-graphite-ink ml-2">
                    DRAG OR ALT+↑/↓ TO REORDER
                  </span>
                )}
              </div>
            ) : null}
          </div>
        </div>

        {error ? <WarningNotice message={error} /> : null}

        {detail.canEdit ? (
          displayedEntries.length === 0 ? (
            <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink py-[22px] border-t border-b border-steel-gray">
              this playlist has no tracks yet.
            </p>
          ) : (
            <div className="w-full">
              <div className="h-[34px] border-b border-ink-black flex items-center gap-[15px] px-1 text-graphite-ink select-none">
                <button
                  type="button"
                  onClick={() => setSort(DEFAULT_TRACK_SORT)}
                  title="Reset to custom playlist order"
                  className={`mono-label w-[28px] text-right shrink-0 cursor-pointer hover:text-ink-black transition-colors ${
                    sort.field === 'default' ? 'text-ink-black' : ''
                  }`}
                >
                  #
                </button>
                <span className="w-[40px] shrink-0" />
                <button
                  type="button"
                  onClick={() => setSort((prev) => toggleTrackSort(prev, 'title'))}
                  title="Sort by song title (A–Z / Z–A)"
                  className={`mono-label flex-1 min-w-0 text-left cursor-pointer hover:text-ink-black transition-colors ${
                    sort.field === 'title' ? 'text-ink-black font-medium' : ''
                  }`}
                >
                  TITLE{sortArrow('title')}
                </button>
                <button
                  type="button"
                  onClick={() => setSort((prev) => toggleTrackSort(prev, 'album'))}
                  title="Sort by album (A–Z / Z–A)"
                  className={`mono-label hidden md:block w-[22%] text-left shrink-0 cursor-pointer hover:text-ink-black transition-colors ${
                    sort.field === 'album' ? 'text-ink-black font-medium' : ''
                  }`}
                >
                  ALBUM{sortArrow('album')}
                </button>
                <button
                  type="button"
                  onClick={() => setSort((prev) => toggleTrackSort(prev, 'added'))}
                  title="Sort by date added (newest / oldest)"
                  className={`mono-label hidden lg:block w-[84px] text-right shrink-0 cursor-pointer hover:text-ink-black transition-colors ${
                    sort.field === 'added' ? 'text-ink-black font-medium' : ''
                  }`}
                >
                  ADDED{sortArrow('added')}
                </button>
                {!isSorted ? <span className="w-[52px] shrink-0" /> : null}
                <span className="w-[24px] shrink-0" />
                <button
                  type="button"
                  onClick={() => setSort((prev) => toggleTrackSort(prev, 'duration'))}
                  title="Sort by song length (longest / shortest)"
                  className={`mono-label w-[52px] text-right shrink-0 cursor-pointer hover:text-ink-black transition-colors ${
                    sort.field === 'duration' ? 'text-ink-black font-medium' : ''
                  }`}
                >
                  LEN{sortArrow('duration')}
                </button>
                <span className="w-[24px] shrink-0" />
              </div>

              <div role="list" aria-label="editable playlist track list">
                {displayedEntries.map((entry, idx) => {
                  const isSaved = Boolean(savedMap[entry.track.uri]);
                  const isDragTarget = !isSorted && dragOverIndex === idx && dragIndex !== idx;

                  const handleDragStart = (event: DragEvent<HTMLDivElement>) => {
                    if (isSorted) return;
                    setDragIndex(idx);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', String(idx));
                  };

                  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
                    if (isSorted) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    if (dragOverIndex !== idx) {
                      setDragOverIndex(idx);
                    }
                  };

                  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
                    if (isSorted) return;
                    event.preventDefault();
                    const fromIdx = dragIndex;
                    setDragIndex(null);
                    setDragOverIndex(null);
                    if (fromIdx !== null && fromIdx !== idx) {
                      void handleReorder(fromIdx, idx);
                    }
                  };

                  return (
                    <div
                      key={`${entry.track.id || entry.track.uri}-${entry.entryIndex}`}
                      draggable={!mutating && !isSorted}
                      onDragStart={handleDragStart}
                      onDragOver={handleDragOver}
                      onDragLeave={() => {
                        if (dragOverIndex === idx) setDragOverIndex(null);
                      }}
                      onDrop={handleDrop}
                      onDragEnd={() => {
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      className={
                        isDragTarget
                          ? 'border-t-2 border-t-ink-black'
                          : dragIndex === idx
                            ? 'opacity-50'
                            : ''
                      }
                    >
                      <TrackRow
                        track={entry.track}
                        index={idx}
                        isCurrent={Boolean(
                          playerState?.item?.uri &&
                            entry.track.uri === playerState.item.uri
                        )}
                        timestampIso={entry.addedAt}
                        isSaved={isSaved}
                        onToggleSave={
                          entry.isLocal
                            ? undefined
                            : () =>
                                toggleSaved({
                                  uri: entry.track.uri,
                                  currentlySaved: isSaved,
                                  label: entry.track.name,
                                })
                        }
                        onPlay={isPremium ? () => handlePlayEntry(entry) : undefined}
                        canReorder={!isSorted}
                        onMoveUp={
                          !isSorted && idx > 0
                            ? () => void handleReorder(idx, idx - 1)
                            : undefined
                        }
                        onMoveDown={
                          !isSorted && idx < displayedEntries.length - 1
                            ? () => void handleReorder(idx, idx + 1)
                            : undefined
                        }
                        actionMenu={
                          <ItemActionMenu
                            itemType="track"
                            id={entry.track.id}
                            name={entry.track.name}
                            uri={entry.track.uri}
                            spotifyUrl={entry.track.spotifyUrl}
                            contextUri={detail.uri}
                            contextPosition={entry.entryIndex}
                            isLocal={entry.isLocal}
                            existingPlaylistIds={[detail.id]}
                            onRemoveFromPlaylist={
                              entry.isLocal
                                ? undefined
                                : () => void handleRemoveTrack(entry.track, entry.entryIndex)
                            }
                          />
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )
        ) : (
          <TrackList
            currentTrackUri={playerState?.item?.uri ?? null}
            emptyMessage="this playlist has no tracks yet."
            items={trackEntries.map((entry) => {
              const isSaved = Boolean(savedMap[entry.track.uri]);
              return {
                key: `${entry.track.id || entry.track.uri}-${entry.entryIndex}`,
                track: entry.track,
                timestampIso: entry.addedAt,
                isSaved,
                onToggleSave: entry.isLocal
                  ? undefined
                  : () =>
                      toggleSaved({
                        uri: entry.track.uri,
                        currentlySaved: isSaved,
                        label: entry.track.name,
                      }),
                onPlay: isPremium ? () => handlePlayEntry(entry) : undefined,
                actionMenu: (
                  <ItemActionMenu
                    itemType="track"
                    id={entry.track.id}
                    name={entry.track.name}
                    uri={entry.track.uri}
                    spotifyUrl={entry.track.spotifyUrl}
                    contextUri={detail.uri}
                    contextPosition={entry.entryIndex}
                    isLocal={entry.isLocal}
                    existingPlaylistIds={[detail.id]}
                  />
                ),
              };
            })}
          />
        )}

        {hasMore ? (
          <div className="pt-[15px] flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="secondary"
              disabled={loadingMore}
              onClick={() => void handleLoadMore()}
            >
              {loadingMore ? 'loading…' : 'load more tracks'}
            </Button>
            {detail.totalTracks > items.length ? (
              <Button
                variant="primary"
                disabled={loadingMore}
                onClick={() => void handleLoadAll()}
              >
                {loadingMore ? 'loading…' : `load all (${detail.totalTracks})`}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

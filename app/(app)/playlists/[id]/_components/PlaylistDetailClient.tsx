'use client';

import { useCallback, useMemo, useState, type DragEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ApiClientError, apiFetch, humanizeApiError } from '@/lib/query/api';
import {
  formatTotalDuration,
  getArtistNames,
  getBestImageUrl,
} from '@/lib/query/format';
import {
  DEFAULT_TRACK_SORT,
  filterTrackItems,
  findDuplicateIndices,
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
import { Modal } from '@/components/ui/Modal';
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
  const [filterQuery, setFilterQuery] = useState('');
  const [dupesModalOpen, setDupesModalOpen] = useState(false);
  const [removingDupes, setRemovingDupes] = useState(false);

  const trackEntries = useMemo(() => extractTracks(items), [items]);
  const duplicateEntries = useMemo(() => {
    const dupIdxList = findDuplicateIndices(trackEntries, (entry) => ({
      uri: entry.track.uri,
      title: entry.track.name,
      primaryArtist: entry.track.artists[0]?.name ?? '',
      isLocal: entry.isLocal,
    }));
    return dupIdxList
      .map((i) => trackEntries[i])
      .filter((e): e is NonNullable<typeof e> => Boolean(e));
  }, [trackEntries]);

  const displayedEntries = useMemo(() => {
    const filtered =
      filterQuery.trim().length > 0
        ? filterTrackItems(trackEntries, filterQuery, (entry) => ({
            title: entry.track.name,
            artists: getArtistNames(entry.track.artists),
            album: entry.track.album.name,
          }))
        : trackEntries;

    if (sort.field === 'default') return filtered;
    return sortTrackItems(filtered, sort, (entry) => ({
      title: entry.track.name,
      album: entry.track.album.name,
      timestampIso: entry.addedAt,
      durationMs: entry.track.durationMs,
    }));
  }, [filterQuery, sort, trackEntries]);
  const isSorted = sort.field !== 'default';
  const isFiltered = filterQuery.trim().length > 0;
  const sortArrow = (field: TrackSortField) =>
    sort.field === field ? (sort.direction === 'asc' ? ' ↑' : ' ↓') : '';
  const trackUris = useMemo(
    () => trackEntries.filter((entry) => !entry.isLocal).map((entry) => entry.track.uri),
    [trackEntries]
  );
  const savedMap = useSavedMap(trackUris);

  const handlePlayEntry = useCallback(
    (
      entry: { entryIndex: number; isLocal: boolean; track: TrackDto },
      displayedIndex?: number
    ) => {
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
      // When sorted or filtered, play following the active visible order for non-local tracks
      if (!entry.isLocal && (isSorted || isFiltered) && displayedIndex !== undefined) {
        const uris = displayedEntries
          .slice(displayedIndex, displayedIndex + 100)
          .filter((e) => !e.isLocal && e.track.uri.startsWith('spotify:track:'))
          .map((e) => e.track.uri);
        if (uris.length > 0) {
          mutatePlayerAction({ action: 'play', uris });
          return;
        }
      }
      mutatePlayerAction({
        action: 'play',
        contextUri: detail.uri,
        offset: { position: entry.entryIndex },
      });
    },
    [
      detail.uri,
      displayedEntries,
      isFiltered,
      isPremium,
      isSdkActive,
      isSorted,
      mutatePlayerAction,
      setDevicePickerOpen,
      showToast,
    ]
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

  const handleRemoveDuplicates = useCallback(async () => {
    if (!detail.canEdit || removingDupes || duplicateEntries.length === 0) return;
    setRemovingDupes(true);
    setError(null);
    try {
      // Group exact duplicate playlist positions by URI so only duplicate copies are removed
      const positionsByUri = new Map<string, number[]>();
      for (const dup of duplicateEntries) {
        const existing = positionsByUri.get(dup.track.uri);
        if (existing) existing.push(dup.entryIndex);
        else positionsByUri.set(dup.track.uri, [dup.entryIndex]);
      }

      const tracksPayload = Array.from(positionsByUri.entries())
        .slice(0, 100)
        .map(([uri, positions]) => ({ uri, positions }));

      await apiFetch<{ snapshotId: string }>(
        `/api/playlists/${encodeURIComponent(detail.id)}/items`,
        {
          method: 'DELETE',
          body: JSON.stringify({ tracks: tracksPayload, snapshotId }),
        }
      );

      setDupesModalOpen(false);
      showToast(
        `removed ${duplicateEntries.length} duplicate ${
          duplicateEntries.length === 1 ? 'track' : 'tracks'
        }`
      );
      await refetchPlaylist();
    } catch (err) {
      const msg = humanizeApiError(err);
      setError(msg);
      showToast({ message: msg, variant: 'warning' });
    } finally {
      setRemovingDupes(false);
    }
  }, [
    detail.canEdit,
    detail.id,
    duplicateEntries,
    refetchPlaylist,
    removingDupes,
    showToast,
    snapshotId,
  ]);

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
              {totalDurationMs > 0
                ? ` · ${formatTotalDuration(totalDurationMs)}${
                    hasMore && items.length < detail.totalTracks
                      ? ` (first ${items.length})`
                      : ''
                  }`
                : ''}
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
                <div className="relative flex items-center w-[200px] sm:w-[220px]">
                  <Icon
                    name="search"
                    size={13}
                    className="absolute left-2.5 text-graphite-ink pointer-events-none"
                  />
                  <input
                    type="search"
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    placeholder="find in playlist…"
                    aria-label="find in playlist"
                    className="w-full h-[28px] pl-7 pr-6 rounded-[5px] bg-surface-white border border-steel-gray text-[12px] text-ink-black placeholder:text-graphite-ink focus:outline-none focus:border-ink-black transition-colors"
                  />
                  {isFiltered ? (
                    <button
                      type="button"
                      aria-label="clear playlist filter"
                      onClick={() => setFilterQuery('')}
                      className="absolute right-1.5 text-graphite-ink hover:text-ink-black cursor-pointer"
                    >
                      <Icon name="close" size={12} />
                    </button>
                  ) : null}
                </div>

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

                {duplicateEntries.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setDupesModalOpen(true)}
                    className="px-2.5 py-1 rounded-[5px] mono-label text-[10px] border border-amber bg-amber/20 text-ink-black hover:bg-amber/30 transition-colors cursor-pointer"
                  >
                    {duplicateEntries.length}{' '}
                    {duplicateEntries.length === 1 ? 'duplicate' : 'duplicates'}
                  </button>
                ) : null}

                {isSorted ? (
                  <button
                    type="button"
                    onClick={() => setSort(DEFAULT_TRACK_SORT)}
                    className="px-2.5 py-1 rounded-[5px] mono-label text-[10px] border border-amber bg-amber/15 text-ink-black hover:bg-amber/25 transition-colors cursor-pointer"
                  >
                    custom order ×
                  </button>
                ) : null}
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
                {!isSorted && !isFiltered ? <span className="w-[52px] shrink-0" /> : null}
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
                      draggable={!mutating && !isSorted && !isFiltered}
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
                        onPlay={isPremium ? () => handlePlayEntry(entry, idx) : undefined}
                        canReorder={!isSorted && !isFiltered}
                        onMoveUp={
                          !isSorted && !isFiltered && idx > 0
                            ? () => void handleReorder(idx, idx - 1)
                            : undefined
                        }
                        onMoveDown={
                          !isSorted && !isFiltered && idx < displayedEntries.length - 1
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
        {detail.canEdit ? (
          <Modal
            open={dupesModalOpen}
            onClose={() => setDupesModalOpen(false)}
            title="duplicate tracks found"
            subtitle={`keeping the first copy of each song and removing ${duplicateEntries.length} extra ${
              duplicateEntries.length === 1 ? 'occurrence' : 'occurrences'
            }.`}
            maxWidthClassName="max-w-[500px]"
            footer={
              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setDupesModalOpen(false)}
                >
                  cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={removingDupes || duplicateEntries.length === 0}
                  onClick={() => void handleRemoveDuplicates()}
                >
                  {removingDupes
                    ? 'removing…'
                    : `remove ${duplicateEntries.length} ${
                        duplicateEntries.length === 1 ? 'duplicate' : 'duplicates'
                      }`}
                </Button>
              </div>
            }
          >
            <ul className="divide-y divide-steel-gray border-t border-b border-steel-gray">
              {duplicateEntries.map((dup) => (
                <li
                  key={`${dup.track.uri}-${dup.entryIndex}`}
                  className="py-2 flex items-center justify-between gap-3 text-[13px]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink-black">{dup.track.name}</p>
                    <p className="truncate text-[12px] text-graphite-ink">
                      {getArtistNames(dup.track.artists)}
                    </p>
                  </div>
                  <span className="mono-label text-[11px] text-graphite-ink shrink-0">
                    #{dup.entryIndex + 1}
                  </span>
                </li>
              ))}
            </ul>
          </Modal>
        ) : null}
      </div>
    </div>
  );
}

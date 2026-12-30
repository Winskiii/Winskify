'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { formatDayHeading, getArtistNames } from '@/lib/query/format';
import {
  DEFAULT_TRACK_SORT,
  filterTrackItems,
  sortTrackItems,
  toggleTrackSort,
  type TrackSortField,
  type TrackSortState,
} from '@/lib/query/sort-tracks';
import { TrackRow } from '@/components/catalog/TrackRow';
import { Icon } from '@/components/ui/Icon';
import { SkeletonTrackRow } from '@/components/ui/Skeleton';
import type { TrackDto } from '@/lib/types/spotify-dto';

export interface TrackListEntry {
  key?: string;
  track: TrackDto;
  timestampIso?: string | null;
  isSaved?: boolean;
  onToggleSave?: () => void;
  onPlay?: () => void;
  faded?: boolean;
  undoAction?: { label: string; onClick: () => void };
  actionMenu?: ReactNode;
}

export interface TrackListProps {
  items: readonly TrackListEntry[];
  currentTrackUri?: string | null;
  showArtwork?: boolean;
  showAlbum?: boolean;
  /** Label for the timestamp column header (defaults to "ADDED", or "PLAYED" when groupByDay). */
  timestampLabel?: string;
  /** Group rows under TODAY / YESTERDAY / DATE mono-label dividers using `timestampIso`. */
  groupByDay?: boolean;
  readOnly?: boolean;
  canReorder?: boolean;
  onReorder?: (fromIndex: number, toIndex: number) => void;
  /** Enable Spotify-style clickable column sorting (Title, Album, Added/Played, Length). Defaults to true. */
  sortable?: boolean;
  /** Enable live in-list filter search bar by title, artist, or album. Defaults to true when >= 5 items. */
  searchable?: boolean;
  searchPlaceholder?: string;
  /** Optional handler invoked when playing a row while sorted or filtered so playback follows visible order. */
  onPlayFromDisplayed?: (displayedTracks: readonly TrackDto[], clickedIndex: number) => void;
  loading?: boolean;
  skeletonCount?: number;
  emptyMessage?: string;
  showHeader?: boolean;
  className?: string;
}

function sortArrow(sort: TrackSortState, field: TrackSortField): string {
  if (sort.field !== field) return '';
  return sort.direction === 'asc' ? ' ↑' : ' ↓';
}

/**
 * Ruled track list container with clickable Spotify-style column sorting,
 * live in-list search filter, optional day dividers, and keyboard reordering.
 */
export function TrackList({
  items,
  currentTrackUri,
  showArtwork = true,
  showAlbum = true,
  timestampLabel,
  groupByDay = false,
  readOnly = false,
  canReorder = false,
  onReorder,
  sortable = true,
  searchable,
  searchPlaceholder = 'filter by title, artist, or album…',
  onPlayFromDisplayed,
  loading = false,
  skeletonCount = 8,
  emptyMessage = 'no tracks found.',
  showHeader = true,
  className = '',
}: TrackListProps) {
  const [sort, setSort] = useState<TrackSortState>(DEFAULT_TRACK_SORT);
  const [filterQuery, setFilterQuery] = useState('');

  const showSearch = searchable ?? items.length >= 5;
  const hasTimestamps = useMemo(
    () => items.some((i) => Boolean(i.timestampIso)),
    [items]
  );

  const displayedItems = useMemo(() => {
    const filtered =
      showSearch && filterQuery.trim().length > 0
        ? filterTrackItems(items, filterQuery, (entry) => ({
            title: entry.track.name,
            artists: getArtistNames(entry.track.artists),
            album: entry.track.album.name,
          }))
        : items;

    if (!sortable || sort.field === 'default') return filtered;
    return sortTrackItems(filtered, sort, (entry) => ({
      title: entry.track.name,
      album: entry.track.album.name,
      timestampIso: entry.timestampIso,
      durationMs: entry.track.durationMs,
    }));
  }, [filterQuery, items, showSearch, sort, sortable]);

  const displayedTracks = useMemo(
    () => displayedItems.map((entry) => entry.track),
    [displayedItems]
  );

  const handleSortClick = (field: Exclude<TrackSortField, 'default'>) => {
    if (!sortable) return;
    setSort((prev) => toggleTrackSort(prev, field));
  };

  if (loading) {
    return (
      <div className={`w-full border-t border-steel-gray ${className}`.trim()}>
        {Array.from({ length: skeletonCount }).map((_, idx) => (
          <SkeletonTrackRow key={idx} />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <p
        className={`text-[13px] leading-[1.5] font-thin text-graphite-ink py-[22px] border-t border-b border-steel-gray ${className}`.trim()}
      >
        {emptyMessage}
      </p>
    );
  }

  const resolvedTimestampLabel = timestampLabel ?? (groupByDay ? 'PLAYED' : 'ADDED');
  const isSorted = sort.field !== 'default';
  const isFiltered = filterQuery.trim().length > 0;
  const showDayDividers =
    groupByDay && !isFiltered && (sort.field === 'default' || sort.field === 'added');
  const effectiveCanReorder = canReorder && !isSorted && !isFiltered;
  let lastDayHeading: string | null = null;

  return (
    <div className={`w-full ${className}`.trim()}>
      {/* Toolbar: In-list search filter + quick sort pills */}
      {(sortable || showSearch) && showHeader ? (
        <div className="pb-2.5 flex flex-wrap items-center justify-between gap-2">
          {showSearch ? (
            <div className="relative flex items-center w-full sm:w-[260px]">
              <Icon
                name="search"
                size={14}
                className="absolute left-2.5 text-graphite-ink pointer-events-none"
              />
              <input
                type="search"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full h-[30px] pl-8 pr-7 rounded-[6px] bg-surface-white border border-steel-gray text-[12px] text-ink-black placeholder:text-graphite-ink focus:outline-none focus:border-ink-black transition-colors"
              />
              {isFiltered ? (
                <button
                  type="button"
                  aria-label="clear filter"
                  onClick={() => setFilterQuery('')}
                  className="absolute right-2 text-graphite-ink hover:text-ink-black cursor-pointer"
                >
                  <Icon name="close" size={13} />
                </button>
              ) : null}
            </div>
          ) : (
            <span />
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            {isFiltered ? (
              <span className="mono-label text-[10px] text-graphite-ink mr-1">
                {displayedItems.length} OF {items.length}
              </span>
            ) : null}

            {sortable && hasTimestamps ? (
              <>
                <button
                  type="button"
                  onClick={() => setSort({ field: 'added', direction: 'desc' })}
                  className={[
                    'px-2 py-0.5 rounded-[4px] mono-label text-[10px] border transition-colors cursor-pointer',
                    sort.field === 'added' && sort.direction === 'desc'
                      ? 'bg-ink-black text-canvas-mist border-ink-black'
                      : 'bg-surface-white text-graphite-ink border-steel-gray hover:text-ink-black',
                  ].join(' ')}
                >
                  newest
                </button>
                <button
                  type="button"
                  onClick={() => setSort({ field: 'added', direction: 'asc' })}
                  className={[
                    'px-2 py-0.5 rounded-[4px] mono-label text-[10px] border transition-colors cursor-pointer',
                    sort.field === 'added' && sort.direction === 'asc'
                      ? 'bg-ink-black text-canvas-mist border-ink-black'
                      : 'bg-surface-white text-graphite-ink border-steel-gray hover:text-ink-black',
                  ].join(' ')}
                >
                  oldest
                </button>
              </>
            ) : null}

            {sortable && isSorted ? (
              <button
                type="button"
                onClick={() => setSort(DEFAULT_TRACK_SORT)}
                className="px-2 py-0.5 rounded-[4px] mono-label text-[10px] border border-amber bg-amber/15 text-ink-black hover:bg-amber/25 transition-colors cursor-pointer"
              >
                reset order ×
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {showHeader ? (
        <div className="h-[34px] border-b border-ink-black flex items-center gap-[15px] px-1 text-graphite-ink select-none">
          {sortable ? (
            <button
              type="button"
              onClick={() => setSort(DEFAULT_TRACK_SORT)}
              title="Reset to default order"
              className={`mono-label w-[28px] text-right shrink-0 cursor-pointer hover:text-ink-black transition-colors ${
                sort.field === 'default' ? 'text-ink-black' : ''
              }`}
            >
              #
            </button>
          ) : (
            <span className="mono-label w-[28px] text-right shrink-0">#</span>
          )}

          {showArtwork ? <span className="w-[40px] shrink-0" /> : null}

          {sortable ? (
            <button
              type="button"
              onClick={() => handleSortClick('title')}
              title="Sort by song title (A–Z / Z–A)"
              className={`mono-label flex-1 min-w-0 text-left cursor-pointer hover:text-ink-black transition-colors ${
                sort.field === 'title' ? 'text-ink-black font-medium' : ''
              }`}
            >
              TITLE{sortArrow(sort, 'title')}
            </button>
          ) : (
            <span className="mono-label flex-1 min-w-0">TITLE</span>
          )}

          {showAlbum ? (
            sortable ? (
              <button
                type="button"
                onClick={() => handleSortClick('album')}
                title="Sort by album (A–Z / Z–A)"
                className={`mono-label hidden md:block w-[22%] text-left shrink-0 cursor-pointer hover:text-ink-black transition-colors ${
                  sort.field === 'album' ? 'text-ink-black font-medium' : ''
                }`}
              >
                ALBUM{sortArrow(sort, 'album')}
              </button>
            ) : (
              <span className="mono-label hidden md:block w-[22%] shrink-0">ALBUM</span>
            )
          ) : null}

          {hasTimestamps ? (
            sortable ? (
              <button
                type="button"
                onClick={() => handleSortClick('added')}
                title={`Sort by ${resolvedTimestampLabel.toLowerCase()} (newest / oldest)`}
                className={`mono-label hidden lg:block w-[84px] text-right shrink-0 cursor-pointer hover:text-ink-black transition-colors ${
                  sort.field === 'added' ? 'text-ink-black font-medium' : ''
                }`}
              >
                {resolvedTimestampLabel}
                {sortArrow(sort, 'added')}
              </button>
            ) : (
              <span className="mono-label hidden lg:block w-[84px] text-right shrink-0">
                {resolvedTimestampLabel}
              </span>
            )
          ) : null}

          {!readOnly ? <span className="w-[24px] shrink-0" /> : null}

          {sortable ? (
            <button
              type="button"
              onClick={() => handleSortClick('duration')}
              title="Sort by song length (longest / shortest)"
              className={`mono-label w-[52px] text-right shrink-0 cursor-pointer hover:text-ink-black transition-colors ${
                sort.field === 'duration' ? 'text-ink-black font-medium' : ''
              }`}
            >
              LEN{sortArrow(sort, 'duration')}
            </button>
          ) : (
            <span className="mono-label w-[52px] text-right shrink-0">LEN</span>
          )}

          <span className="w-[24px] shrink-0" />
        </div>
      ) : null}

      {displayedItems.length === 0 ? (
        <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink py-[22px] border-b border-steel-gray">
          no tracks match &ldquo;{filterQuery.trim()}&rdquo;.
        </p>
      ) : (
        <div role="list" aria-label="track list">
          {displayedItems.map((entry, idx) => {
            const dayHeading =
              showDayDividers && entry.timestampIso ? formatDayHeading(entry.timestampIso) : null;
            const renderDayDivider = Boolean(dayHeading && dayHeading !== lastDayHeading);
            if (dayHeading) {
              lastDayHeading = dayHeading;
            }

            const playHandler =
              (isSorted || isFiltered) && onPlayFromDisplayed
                ? () => onPlayFromDisplayed(displayedTracks, idx)
                : entry.onPlay;

            return (
              <div key={entry.key ?? `${entry.track.id}-${idx}`}>
                {renderDayDivider && dayHeading ? (
                  <div className="pt-[22px] pb-2 border-b border-ink-black">
                    <span className="mono-label text-ink-black">{dayHeading}</span>
                  </div>
                ) : null}
                <TrackRow
                  track={entry.track}
                  index={idx}
                  isCurrent={Boolean(currentTrackUri && entry.track.uri === currentTrackUri)}
                  showArtwork={showArtwork}
                  showAlbum={showAlbum}
                  timestampIso={entry.timestampIso}
                  isSaved={entry.isSaved}
                  onToggleSave={entry.onToggleSave}
                  onPlay={playHandler}
                  faded={entry.faded}
                  undoAction={entry.undoAction}
                  canReorder={effectiveCanReorder}
                  onMoveUp={
                    effectiveCanReorder && onReorder && idx > 0
                      ? () => onReorder(idx, idx - 1)
                      : undefined
                  }
                  onMoveDown={
                    effectiveCanReorder && onReorder && idx < displayedItems.length - 1
                      ? () => onReorder(idx, idx + 1)
                      : undefined
                  }
                  readOnly={readOnly}
                  actionMenu={entry.actionMenu}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

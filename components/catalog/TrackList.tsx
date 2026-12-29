'use client';

import type { ReactNode } from 'react';
import { formatDayHeading } from '@/lib/query/format';
import { TrackRow } from '@/components/catalog/TrackRow';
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
  /** Group rows under TODAY / YESTERDAY / DATE mono-label dividers using `timestampIso`. */
  groupByDay?: boolean;
  readOnly?: boolean;
  canReorder?: boolean;
  onReorder?: (fromIndex: number, toIndex: number) => void;
  loading?: boolean;
  skeletonCount?: number;
  emptyMessage?: string;
  showHeader?: boolean;
  className?: string;
}

/**
 * Ruled track list container with optional column header, day dividers, and keyboard reordering.
 */
export function TrackList({
  items,
  currentTrackUri,
  showArtwork = true,
  showAlbum = true,
  groupByDay = false,
  readOnly = false,
  canReorder = false,
  onReorder,
  loading = false,
  skeletonCount = 8,
  emptyMessage = 'no tracks found.',
  showHeader = true,
  className = '',
}: TrackListProps) {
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

  let lastDayHeading: string | null = null;

  return (
    <div className={`w-full ${className}`.trim()}>
      {showHeader ? (
        <div
          aria-hidden="true"
          className="h-[33px] border-b border-ink-black flex items-center gap-[15px] px-1 text-graphite-ink"
        >
          <span className="mono-label w-[28px] text-right shrink-0">#</span>
          {showArtwork ? <span className="w-[40px] shrink-0" /> : null}
          <span className="mono-label flex-1 min-w-0">TITLE</span>
          {showAlbum ? (
            <span className="mono-label hidden md:block w-[22%] shrink-0">ALBUM</span>
          ) : null}
          {items.some((i) => Boolean(i.timestampIso)) ? (
            <span className="mono-label hidden lg:block w-[72px] text-right shrink-0">
              TIME
            </span>
          ) : null}
          {!readOnly ? <span className="w-[24px] shrink-0" /> : null}
          <span className="mono-label w-[44px] text-right shrink-0">LEN</span>
          <span className="w-[24px] shrink-0" />
        </div>
      ) : null}

      <div role="list" aria-label="track list">
        {items.map((entry, idx) => {
          const dayHeading =
            groupByDay && entry.timestampIso ? formatDayHeading(entry.timestampIso) : null;
          const renderDayDivider = Boolean(dayHeading && dayHeading !== lastDayHeading);
          if (dayHeading) {
            lastDayHeading = dayHeading;
          }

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
                onPlay={entry.onPlay}
                faded={entry.faded}
                undoAction={entry.undoAction}
                canReorder={canReorder}
                onMoveUp={
                  canReorder && onReorder && idx > 0
                    ? () => onReorder(idx, idx - 1)
                    : undefined
                }
                onMoveDown={
                  canReorder && onReorder && idx < items.length - 1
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
    </div>
  );
}

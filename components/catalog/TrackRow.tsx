'use client';

import type { KeyboardEvent, ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  formatDuration,
  formatRank,
  formatRelativeTime,
  getArtistNames,
  getBestImageUrl,
} from '@/lib/query/format';
import { Icon } from '@/components/ui/Icon';
import { OpenInSpotifyLink } from '@/components/chrome/SpotifyAttribution';
import type { TrackDto } from '@/lib/types/spotify-dto';

export interface TrackRowProps {
  track: TrackDto;
  index: number;
  isCurrent?: boolean;
  showArtwork?: boolean;
  showAlbum?: boolean;
  timestampIso?: string | null;
  isSaved?: boolean;
  onToggleSave?: () => void;
  onPlay?: () => void;
  /** Optional fading state (e.g., pending undo removal in Saved Tracks). */
  faded?: boolean;
  /** Optional inline undo action rendered when faded. */
  undoAction?: { label: string; onClick: () => void };
  /** Keyboard reorder support (`alt+↑` / `alt+↓`) for editable playlists. */
  canReorder?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  /** Read-only mode hides save & play controls and shows direct Open in Spotify link. */
  readOnly?: boolean;
  actionMenu?: ReactNode;
}

/**
 * 48px ruled track row with 1px Steel Gray bottom border.
 * Active playing track gets a 2px black left rule and weight-300 title.
 * Preserves original Spotify casing for track, artist, and album metadata.
 */
export function TrackRow({
  track,
  index,
  isCurrent = false,
  showArtwork = true,
  showAlbum = true,
  timestampIso,
  isSaved = false,
  onToggleSave,
  onPlay,
  faded = false,
  undoAction,
  canReorder = false,
  onMoveUp,
  onMoveDown,
  readOnly = false,
  actionMenu,
}: TrackRowProps) {
  const artwork = showArtwork ? getBestImageUrl(track.album.images, 80) : null;
  const rawArtistNames = getArtistNames(track.artists);
  const artistNames = rawArtistNames || (track.isLocal ? 'local file' : '');
  const relativeTime = timestampIso ? formatRelativeTime(timestampIso) : '';

  const handleRowKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!canReorder || !event.altKey) return;
    if (event.key === 'ArrowUp' && onMoveUp) {
      event.preventDefault();
      onMoveUp();
    } else if (event.key === 'ArrowDown' && onMoveDown) {
      event.preventDefault();
      onMoveDown();
    }
  };

  return (
    <div
      role="listitem"
      tabIndex={canReorder ? 0 : undefined}
      onKeyDown={handleRowKeyDown}
      aria-label={canReorder ? `${track.name} by ${artistNames}. press alt plus arrow up or down to reorder` : undefined}
      className={[
        'group/row min-h-[48px] py-1 border-b border-steel-gray flex items-center gap-[15px] px-1 transition-opacity duration-[120ms] ease-linear',
        isCurrent ? 'border-l-2 border-l-ink-black pl-2' : '',
        faded ? 'opacity-30' : 'hover:bg-surface-white/60',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Index / Play trigger */}
      <div className="w-[28px] shrink-0 flex items-center justify-end">
        {!readOnly && onPlay ? (
          <>
            <span className="mono-label text-graphite-ink group-hover/row:hidden group-focus-within/row:hidden">
              {formatRank(index + 1)}
            </span>
            <button
              type="button"
              onClick={onPlay}
              aria-label={`play ${track.name}`}
              className="hidden group-hover/row:inline-flex group-focus-within/row:inline-flex items-center justify-center min-w-[24px] min-h-[24px] text-ink-black cursor-pointer"
            >
              <Icon name="play" size={14} filled />
            </button>
          </>
        ) : (
          <span className="mono-label text-graphite-ink">{formatRank(index + 1)}</span>
        )}
      </div>

      {/* 40×40 flush square artwork */}
      {showArtwork ? (
        <div className="w-[40px] h-[40px] shrink-0 bg-surface-white overflow-hidden relative">
          {artwork ? (
            <Image
              src={artwork}
              alt={track.album.name}
              width={40}
              height={40}
              className="w-[40px] h-[40px] object-cover block"
            />
          ) : (
            <div className="w-full h-full border border-steel-gray" aria-hidden="true" />
          )}
        </div>
      ) : null}

      {/* Title + explicit badge + artist */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          {!readOnly && onPlay ? (
            <button
              type="button"
              onClick={onPlay}
              className="truncate text-left text-[13px] leading-[1.5] font-light text-ink-black hover:underline underline-offset-4 cursor-pointer"
            >
              {track.name}
            </button>
          ) : (
            <span className="truncate text-[13px] leading-[1.5] font-light text-ink-black">
              {track.name}
            </span>
          )}
          {track.isLocal ? (
            <span
              aria-label="local file"
              title="local file on your device"
              className="inline-flex items-center justify-center px-1 h-[15px] border border-graphite-ink text-[9px] leading-none font-normal uppercase text-graphite-ink shrink-0"
            >
              LOCAL
            </span>
          ) : null}
          {track.explicit ? (
            <span
              aria-label="explicit"
              title="explicit"
              className="inline-flex items-center justify-center w-[13px] h-[13px] border border-ink-black text-[9px] leading-none font-light text-ink-black shrink-0"
            >
              E
            </span>
          ) : null}
        </div>
        <p className="truncate text-[13px] leading-[1.5] font-thin text-graphite-ink">
          {!readOnly && !track.isLocal && track.artists.length > 0 ? (
            track.artists.map((artist, idx) => (
              <span key={`${artist.id || artist.name}-${idx}`}>
                {artist.id ? (
                  <Link
                    href={`/artist/${artist.id}`}
                    className="hover:text-ink-black hover:underline underline-offset-4 transition-colors duration-[120ms]"
                  >
                    {artist.name}
                  </Link>
                ) : (
                  <span>{artist.name}</span>
                )}
                {idx < track.artists.length - 1 ? ', ' : null}
              </span>
            ))
          ) : (
            artistNames
          )}
        </p>
      </div>

      {/* Album column (hidden on sm) */}
      {showAlbum ? (
        <div className="hidden md:block w-[22%] min-w-0 shrink-0">
          {!readOnly && !track.isLocal && track.album.id ? (
            <Link
              href={`/album/${track.album.id}`}
              className="block truncate text-[13px] leading-[1.5] font-thin text-graphite-ink hover:text-ink-black hover:underline underline-offset-4"
            >
              {track.album.name}
            </Link>
          ) : (
            <p className="truncate text-[13px] leading-[1.5] font-thin text-graphite-ink">
              {track.album.name || (track.isLocal ? 'local files' : '')}
            </p>
          )}
        </div>
      ) : null}

      {/* Added / played timestamp */}
      {relativeTime ? (
        <span className="hidden lg:inline-block w-[72px] text-right text-[13px] leading-[1.5] font-thin text-graphite-ink shrink-0">
          {relativeTime}
        </span>
      ) : null}

      {/* Inline undo link when row is faded pending removal */}
      {undoAction ? (
        <button
          type="button"
          onClick={undoAction.onClick}
          className="text-[13px] leading-[1.5] font-light text-link hover:underline underline-offset-4 cursor-pointer shrink-0 min-h-[24px] px-1"
        >
          {undoAction.label}
        </button>
      ) : null}

      {/* Reorder buttons when editable */}
      {canReorder && !readOnly ? (
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onMoveUp}
            disabled={!onMoveUp}
            aria-label={`move ${track.name} up`}
            className="inline-flex items-center justify-center min-w-[24px] min-h-[24px] text-graphite-ink hover:text-ink-black disabled:opacity-30 cursor-pointer"
          >
            <Icon name="arrow-up" size={14} />
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={!onMoveDown}
            aria-label={`move ${track.name} down`}
            className="inline-flex items-center justify-center min-w-[24px] min-h-[24px] text-graphite-ink hover:text-ink-black disabled:opacity-30 cursor-pointer"
          >
            <Icon name="arrow-down" size={14} />
          </button>
        </div>
      ) : null}

      {/* Save heart */}
      {!readOnly && onToggleSave ? (
        <button
          type="button"
          onClick={onToggleSave}
          aria-label={isSaved ? `remove ${track.name} from library` : `save ${track.name} to library`}
          aria-pressed={isSaved}
          className="inline-flex items-center justify-center min-w-[24px] min-h-[24px] text-ink-black hover:opacity-75 cursor-pointer shrink-0"
        >
          <Icon name="heart" size={16} filled={isSaved} />
        </button>
      ) : null}

      {/* Duration */}
      <span className="mono-label text-graphite-ink w-[44px] text-right shrink-0">
        {formatDuration(track.durationMs)}
      </span>

      {/* Action menu or direct Open in Spotify link */}
      {actionMenu ? (
        <div className="shrink-0">{actionMenu}</div>
      ) : (
        <OpenInSpotifyLink
          url={track.spotifyUrl}
          label={`open ${track.name} in spotify`}
          compact
        />
      )}
    </div>
  );
}

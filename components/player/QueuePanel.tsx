'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  usePlayerAction,
  usePlayerQueue,
  usePlayerRuntime,
} from '@/lib/query/usePlayerState';
import {
  formatDuration,
  getItemArtwork,
  getItemSecondaryText,
  isSafeSpotifyUrl,
  isTrackDto,
} from '@/lib/query/format';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { SkeletonTrackRow } from '@/components/ui/Skeleton';
import type { EpisodeDto, TrackDto } from '@/lib/types/spotify-dto';

interface QueueRowProps {
  item: TrackDto | EpisodeDto;
  indexLabel: string;
  isCurrent?: boolean;
  canPlay: boolean;
  onPlay?: () => void;
}

function QueueRow({ item, indexLabel, isCurrent = false, canPlay, onPlay }: QueueRowProps) {
  const artwork = getItemArtwork(item, 80);
  const secondary = getItemSecondaryText(item);
  const safeUrl = isSafeSpotifyUrl(item.spotifyUrl) ? item.spotifyUrl : null;

  return (
    <div
      className={[
        'h-[48px] border-b border-steel-gray flex items-center gap-[15px] px-1',
        isCurrent ? 'border-l-2 border-l-ink-black pl-2' : '',
      ].join(' ')}
    >
      <span className="mono-label text-graphite-ink w-[24px] shrink-0 text-right">
        {indexLabel}
      </span>

      <div className="w-[40px] h-[40px] shrink-0 bg-surface-white overflow-hidden relative">
        {artwork ? (
          <Image
            src={artwork}
            alt={item.name}
            width={40}
            height={40}
            className="w-[40px] h-[40px] object-cover"
          />
        ) : (
          <div className="w-full h-full border border-steel-gray" aria-hidden="true" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        {canPlay && onPlay ? (
          <button
            type="button"
            onClick={onPlay}
            className="block max-w-full truncate text-left text-[13px] leading-[1.5] font-light text-ink-black hover:underline underline-offset-4 cursor-pointer"
          >
            {item.name}
          </button>
        ) : (
          <p className="truncate text-[13px] leading-[1.5] font-light text-ink-black">
            {item.name}
          </p>
        )}
        <p className="truncate text-[13px] leading-[1.5] font-thin text-graphite-ink">
          {isTrackDto(item) && item.artists.length > 0 ? (
            item.artists.map((artist, idx) => (
              <span key={`${artist.id || artist.name}-${idx}`}>
                {artist.id && !item.isLocal ? (
                  <Link
                    href={`/artist/${artist.id}`}
                    className="hover:text-ink-black hover:underline underline-offset-4"
                  >
                    {artist.name}
                  </Link>
                ) : (
                  <span>{artist.name}</span>
                )}
                {idx < item.artists.length - 1 ? ', ' : null}
              </span>
            ))
          ) : (
            secondary
          )}
        </p>
      </div>

      <span className="mono-label text-graphite-ink shrink-0">
        {formatDuration(item.durationMs)}
      </span>

      {safeUrl ? (
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`open ${item.name} in spotify`}
          className="inline-flex items-center justify-center min-w-[24px] min-h-[24px] text-link hover:underline shrink-0"
        >
          <Icon name="external" size={14} />
        </a>
      ) : null}
    </div>
  );
}

export interface QueuePanelProps {
  enabled?: boolean;
  className?: string;
}

/**
 * Inline queue panel showing "now playing" and "next up" from GET /api/player/queue.
 */
export function QueuePanel({ enabled = true, className = '' }: QueuePanelProps) {
  const { isPremium } = usePlayerRuntime();
  const { data, isLoading, isError, refetch, isFetching } = usePlayerQueue({ enabled });
  const { mutatePlayerAction } = usePlayerAction();

  const handlePlayItem = (uri: string) => {
    if (!isPremium) return;
    mutatePlayerAction({ action: 'play', uris: [uri] });
  };

  return (
    <section aria-label="playback queue" className={`flex flex-col gap-[22px] ${className}`.trim()}>
      <div className="flex items-center justify-between border-b border-ink-black pb-2">
        <h2 className="mono-label text-ink-black">QUEUE</h2>
        <Button
          variant="text"
          size="sm"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          {isFetching ? 'refreshing' : 'refresh'}
        </Button>
      </div>

      {isLoading ? (
        <div>
          <SkeletonTrackRow />
          <SkeletonTrackRow />
          <SkeletonTrackRow />
        </div>
      ) : isError ? (
        <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
          queue unavailable right now.
        </p>
      ) : !data?.currentlyPlaying && (!data?.queue || data.queue.length === 0) ? (
        <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
          queue is empty. nothing playing.
        </p>
      ) : (
        <div className="flex flex-col gap-[22px]">
          {data.currentlyPlaying ? (
            <div>
              <p className="mono-label text-graphite-ink mb-2">NOW PLAYING</p>
              <div className="border-t border-steel-gray">
                <QueueRow
                  item={data.currentlyPlaying}
                  indexLabel="00"
                  isCurrent
                  canPlay={false}
                />
              </div>
            </div>
          ) : null}

          <div>
            <p className="mono-label text-graphite-ink mb-2">NEXT UP</p>
            {data.queue.length === 0 ? (
              <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink border-t border-steel-gray pt-3">
                no upcoming tracks in queue.
              </p>
            ) : (
              <div className="border-t border-steel-gray">
                {data.queue.map((entry, idx) => {
                  const isLocalTrack =
                    (isTrackDto(entry.item) && Boolean(entry.item.isLocal)) ||
                    entry.item.uri.startsWith('spotify:local:');
                  return (
                    <QueueRow
                      key={`${entry.item.uri}-${idx}`}
                      item={entry.item}
                      indexLabel={String(idx + 1).padStart(2, '0')}
                      canPlay={isPremium && !isLocalTrack}
                      onPlay={isLocalTrack ? undefined : () => handlePlayItem(entry.item.uri)}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Modal wrapper for QueuePanel, toggled via TransportBar or the `q` shortcut.
 */
export function QueueModal() {
  const { isQueueOpen, setQueueOpen } = usePlayerRuntime();
  return (
    <Modal
      open={isQueueOpen}
      onClose={() => setQueueOpen(false)}
      title="queue"
      maxWidthClassName="max-w-[600px]"
    >
      <QueuePanel enabled={isQueueOpen} />
    </Modal>
  );
}

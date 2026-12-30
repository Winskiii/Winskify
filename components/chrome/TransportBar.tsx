'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  getNextRepeatState,
  useInterpolatedProgress,
  usePlayerAction,
  usePlayerRuntime,
  usePlayerState,
  useSmartShuffle,
} from '@/lib/query/usePlayerState';
import { getItemArtwork, getItemSecondaryText, isTrackDto } from '@/lib/query/format';
import { Controls } from '@/components/player/Controls';
import { ProgressLine } from '@/components/player/ProgressLine';
import { SleepTimerMenu } from '@/components/player/SleepTimerMenu';
import { VolumeSlider } from '@/components/player/VolumeSlider';
import { Icon } from '@/components/ui/Icon';
import { WarningTriangle } from '@/components/ui/WarningTriangle';
import type { PlaybackStateDto } from '@/lib/types/spotify-dto';

export interface TransportBarProps {
  /** Optional static preview state (used in /dev/kitchen-sink without live polling). */
  previewState?: PlaybackStateDto | null;
  /** Override fixed positioning for embedded preview mode. */
  embedded?: boolean;
  /** Override premium flag for embedded preview mode. */
  previewPremium?: boolean;
}

/**
 * Signature fixed-bottom 84px Carbon transport bar.
 * Exact 3-column symmetric CSS grid so playback controls + progress bar sit mathematically
 * centered on screen, with 84×84 flush-left artwork and scroll-wheel volume on the right.
 */
export function TransportBar({
  previewState,
  embedded = false,
  previewPremium,
}: TransportBarProps) {
  const isPreview = previewState !== undefined;
  const {
    isPremium: runtimePremium,
    setDevicePickerOpen,
    setQueueOpen,
    isQueueOpen,
    setLyricsOpen,
    isLyricsOpen,
    playbackHealth,
    setPlaybackHealth,
  } = usePlayerRuntime();
  const isPremium = previewPremium ?? runtimePremium;

  const { data: liveState } = usePlayerState({ enabled: !isPreview });
  const state = isPreview ? previewState : liveState;
  const { mutatePlayerAction } = usePlayerAction();
  const { triggerSmartShuffle, isPending: smartShufflePending } = useSmartShuffle();

  const progressMs = useInterpolatedProgress(state);
  const item = state?.item ?? null;
  const artwork = getItemArtwork(item, 168);
  const secondaryText = getItemSecondaryText(item);
  const durationMs = item?.durationMs ?? 0;

  // Polite live-region announcement whenever the active track changes
  const lastAnnouncedIdRef = useRef<string | null>(null);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    if (!item || !item.id) return;
    if (lastAnnouncedIdRef.current !== item.id) {
      lastAnnouncedIdRef.current = item.id;
      const byPart = secondaryText ? ` by ${secondaryText}` : '';
      setAnnouncement(`now playing: ${item.name}${byPart}`);
    }
  }, [item, secondaryText]);

  const handlePlayPause = () => {
    if (isPreview) return;
    mutatePlayerAction({ action: state?.isPlaying ? 'pause' : 'play' });
  };

  const handleNext = () => {
    if (isPreview) return;
    mutatePlayerAction({ action: 'next' });
  };

  const handlePrevious = () => {
    if (isPreview) return;
    mutatePlayerAction({ action: 'previous' });
  };

  const handleToggleShuffle = () => {
    if (isPreview) return;
    mutatePlayerAction({ action: 'shuffle', state: !state?.shuffleState });
  };

  const handleCycleRepeat = () => {
    if (isPreview) return;
    mutatePlayerAction({ action: 'repeat', state: getNextRepeatState(state) });
  };

  const handleSeek = (positionMs: number) => {
    if (isPreview) return;
    mutatePlayerAction({ action: 'seek', positionMs });
  };

  const handleVolume = (volumePercent: number) => {
    if (isPreview) return;
    mutatePlayerAction({ action: 'volume', volumePercent });
  };

  const containerPosition = embedded
    ? 'relative w-full'
    : 'fixed bottom-0 left-0 right-0 z-30 w-full';

  const showHealthStrip = !isPreview && playbackHealth.status !== 'ok';
  const healthBadgeLabel =
    playbackHealth.status === 'offline'
      ? 'OFFLINE'
      : playbackHealth.status === 'lagged'
        ? 'NETWORK LAG · AUTO-PAUSED'
        : 'BUFFERING';

  return (
    <aside
      aria-label="playback transport"
      data-surface="carbon"
      className={`${containerPosition} h-[84px] bg-carbon text-canvas-mist border-t border-canvas-mist/20`}
    >
      {/* Live visual feedback strip when lagging, buffering, or offline */}
      {showHealthStrip ? (
        <div
          role="status"
          aria-live="polite"
          className="absolute bottom-full left-0 right-0 bg-amber text-ink-black border-t border-ink-black/15 px-[15px] md:px-[33px] py-1.5 flex items-center justify-between gap-3 text-[12px]"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className="inline-block w-[8px] h-[8px] rounded-full bg-ink-black animate-pulse shrink-0"
            />
            <span className="mono-label font-medium text-ink-black shrink-0">
              {healthBadgeLabel}
            </span>
            {playbackHealth.message ? (
              <span className="truncate text-ink-black/90 font-normal">
                — {playbackHealth.message}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {playbackHealth.status === 'lagged' && isPremium ? (
              <button
                type="button"
                onClick={() => mutatePlayerAction({ action: 'play' })}
                className="px-2.5 py-0.5 rounded-[4px] bg-ink-black text-canvas-mist mono-label text-[10px] hover:opacity-85 cursor-pointer"
              >
                resume
              </button>
            ) : null}
            <button
              type="button"
              aria-label="dismiss network notice"
              onClick={() =>
                setPlaybackHealth({ status: 'ok', message: null, updatedAt: Date.now() })
              }
              className="inline-flex items-center justify-center w-[20px] h-[20px] text-ink-black hover:opacity-70 cursor-pointer"
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        </div>
      ) : null}

      {/* Track-change polite announcement for screen readers */}
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>

      <div className="h-full w-full grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_minmax(420px,560px)_minmax(0,1fr)] items-center gap-[15px] pr-[15px] md:pr-[33px]">
        {/* Left: Flush-left 84×84 artwork + track metadata */}
        <div className="flex items-center gap-[15px] min-w-0 h-full pr-2">
          <Link
            href="/player"
            aria-label={item ? `open player for ${item.name}` : 'open player'}
            className="w-[84px] h-[84px] shrink-0 bg-surface-white/10 block overflow-hidden relative hover:opacity-90 transition-opacity duration-[120ms] ease-linear"
          >
            {artwork ? (
              <Image
                src={artwork}
                alt={item?.name ?? 'album artwork'}
                width={84}
                height={84}
                className="w-[84px] h-[84px] object-cover block"
              />
            ) : (
              <div
                className="w-full h-full flex items-center justify-center border-r border-canvas-mist/15 text-graphite"
                aria-hidden="true"
              >
                <Icon name="disc" size={24} />
              </div>
            )}
          </Link>

          <div className="min-w-0 flex-1">
            {item ? (
              <>
                <Link
                  href={isTrackDto(item) && item.album.id && !item.isLocal ? `/album/${item.album.id}` : '/player'}
                  className="block truncate text-[14px] leading-[1.35] font-medium text-canvas-mist hover:text-amber hover:underline underline-offset-4 transition-colors duration-[120ms]"
                >
                  {item.name}
                </Link>
                {isTrackDto(item) && item.artists.length > 0 ? (
                  <p className="truncate text-[13px] leading-[1.4] font-normal text-graphite mt-0.5">
                    {item.artists.map((artist, idx) => (
                      <span key={`${artist.id || artist.name}-${idx}`}>
                        {artist.id && !item.isLocal ? (
                          <Link
                            href={`/artist/${artist.id}`}
                            className="hover:text-canvas-mist hover:underline underline-offset-4 transition-colors duration-[120ms]"
                          >
                            {artist.name}
                          </Link>
                        ) : (
                          <span>{artist.name}</span>
                        )}
                        {idx < item.artists.length - 1 ? ', ' : null}
                      </span>
                    ))}
                  </p>
                ) : (
                  <p className="truncate text-[13px] leading-[1.4] font-normal text-graphite mt-0.5">
                    {secondaryText}
                  </p>
                )}
              </>
            ) : (
              <p className="text-[13px] leading-[1.5] font-normal text-graphite truncate">
                nothing playing.
              </p>
            )}
          </div>
        </div>

        {/* Center: Mathematically centered enlarged controls + progress line */}
        <div className="w-full flex flex-col items-center justify-center gap-1.5 px-2">
          {!isPremium ? (
            <div className="flex items-center gap-2 text-[13px] leading-[1.5] font-normal text-canvas-mist">
              <WarningTriangle size="sm" label="spotify premium required" />
              <span className="truncate">playback control needs spotify premium.</span>
            </div>
          ) : (
            <Controls
              state={state}
              isPremium={isPremium}
              onPlayPause={handlePlayPause}
              onNext={handleNext}
              onPrevious={handlePrevious}
              onToggleShuffle={handleToggleShuffle}
              onSmartShuffle={
                isPreview ? undefined : () => triggerSmartShuffle({ mode: 'balanced' })
              }
              smartShufflePending={smartShufflePending}
              onCycleRepeat={handleCycleRepeat}
              surface="carbon"
            />
          )}

          <div className="hidden sm:block w-full">
            <ProgressLine
              progressMs={progressMs}
              durationMs={durationMs}
              disabled={!isPremium || Boolean(state?.disallows?.seeking) || !item}
              onSeek={handleSeek}
              surface="carbon"
              showTimes
            />
          </div>
        </div>

        {/* Right: Device picker, queue, and scroll-wheel volume */}
        <div className="flex items-center justify-end gap-[12px] min-w-0">
          <button
            type="button"
            onClick={() => {
              if (!isPreview) setDevicePickerOpen(true);
            }}
            aria-label={
              state?.device?.name
                ? `playback device: ${state.device.name}`
                : 'choose playback device'
            }
            title={
              state?.device?.name
                ? `Playback Device: ${state.device.name} (click to switch)`
                : 'Choose Playback Device'
            }
            className="inline-flex items-center gap-2 px-2 min-w-[34px] min-h-[34px] rounded-[5px] text-[13px] leading-[1.5] font-normal text-canvas-mist hover:bg-canvas-mist/10 hover:text-amber transition-colors duration-[120ms] ease-linear cursor-pointer"
          >
            <Icon name="device-speaker" size={20} />
            <span className="hidden lg:inline max-w-[140px] truncate">
              {state?.device?.name ?? 'device'}
            </span>
          </button>

          <SleepTimerMenu state={state} disabled={isPreview} />

          <button
            type="button"
            onClick={() => {
              if (!isPreview) setLyricsOpen(!isLyricsOpen);
            }}
            aria-label="open synced lyrics"
            aria-pressed={isLyricsOpen}
            title="Synced Lyrics"
            className={[
              'inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-[5px] transition-colors duration-[120ms] ease-linear cursor-pointer',
              isLyricsOpen
                ? 'bg-canvas-mist text-carbon'
                : 'text-canvas-mist hover:bg-canvas-mist/10 hover:text-amber',
            ].join(' ')}
          >
            <Icon name="lyrics" size={20} />
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isPreview) setQueueOpen(!isQueueOpen);
            }}
            aria-label="open queue"
            aria-pressed={isQueueOpen}
            title="Playback Queue"
            className={[
              'inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-[5px] transition-colors duration-[120ms] ease-linear cursor-pointer',
              isQueueOpen
                ? 'bg-canvas-mist text-carbon'
                : 'text-canvas-mist hover:bg-canvas-mist/10 hover:text-amber',
            ].join(' ')}
          >
            <Icon name="queue" size={20} />
          </button>

          <div className="hidden md:flex items-center">
            <VolumeSlider
              volumePercent={state?.device?.volumePercent ?? null}
              supportsVolume={state?.device?.supportsVolume ?? Boolean(state?.device)}
              disabled={!isPremium || !state?.device}
              onChange={handleVolume}
              surface="carbon"
            />
          </div>
        </div>
      </div>
    </aside>
  );
}

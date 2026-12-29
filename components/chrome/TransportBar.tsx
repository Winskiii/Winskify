'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  useInterpolatedProgress,
  usePlayerAction,
  usePlayerRuntime,
  usePlayerState,
} from '@/lib/query/usePlayerState';
import { getItemArtwork, getItemSecondaryText } from '@/lib/query/format';
import { Controls } from '@/components/player/Controls';
import { ProgressLine } from '@/components/player/ProgressLine';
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
 * Signature fixed-bottom 66px Carbon transport bar.
 * Artwork flush-left at 66×66; hairline controls + progress line centered;
 * device picker, queue, and 96px volume slider on the right.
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
  } = usePlayerRuntime();
  const isPremium = previewPremium ?? runtimePremium;

  const { data: liveState } = usePlayerState({ enabled: !isPreview });
  const state = isPreview ? previewState : liveState;
  const { mutatePlayerAction } = usePlayerAction();

  const progressMs = useInterpolatedProgress(state);
  const item = state?.item ?? null;
  const artwork = getItemArtwork(item, 132);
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
    const current = state?.repeatState ?? 'off';
    const next: 'off' | 'context' | 'track' =
      current === 'off' ? 'context' : current === 'context' ? 'track' : 'off';
    mutatePlayerAction({ action: 'repeat', state: next });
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

  return (
    <aside
      aria-label="playback transport"
      data-surface="carbon"
      className={`${containerPosition} h-[66px] bg-carbon text-canvas-mist border-t border-canvas-mist/15`}
    >
      {/* Track-change polite announcement for screen readers */}
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>

      <div className="h-full w-full flex items-center justify-between gap-[15px] pr-[15px] md:pr-[33px] lg:pr-[66px]">
        {/* Flush-left 66×66 artwork + track metadata */}
        <div className="flex items-center gap-[15px] min-w-0 w-[220px] md:w-[280px] shrink-0 h-full">
          <Link
            href="/player"
            aria-label={item ? `open player for ${item.name}` : 'open player'}
            className="w-[66px] h-[66px] shrink-0 bg-surface-white/10 block overflow-hidden relative"
          >
            {artwork ? (
              <Image
                src={artwork}
                alt={item?.name ?? 'album artwork'}
                width={66}
                height={66}
                className="w-[66px] h-[66px] object-cover block"
              />
            ) : (
              <div
                className="w-full h-full flex items-center justify-center border-r border-canvas-mist/15 text-graphite"
                aria-hidden="true"
              >
                <Icon name="disc" size={20} />
              </div>
            )}
          </Link>

          <div className="min-w-0 flex-1">
            {item ? (
              <>
                <Link
                  href="/player"
                  className="block truncate text-[13px] leading-[1.5] font-light text-canvas-mist hover:underline underline-offset-4"
                >
                  {item.name}
                </Link>
                <p className="truncate text-[13px] leading-[1.5] font-thin text-graphite">
                  {secondaryText}
                </p>
              </>
            ) : (
              <p className="text-[13px] leading-[1.5] font-thin text-graphite truncate">
                nothing playing.
              </p>
            )}
          </div>
        </div>

        {/* Center controls & progress line */}
        <div className="flex-1 min-w-0 max-w-[560px] flex flex-col items-center justify-center gap-0.5">
          {!isPremium ? (
            <div className="flex items-center gap-2 text-[13px] leading-[1.5] font-thin text-canvas-mist">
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

        {/* Right device picker, queue, and volume */}
        <div className="flex items-center justify-end gap-[15px] shrink-0">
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
            className="inline-flex items-center gap-1.5 min-w-[24px] min-h-[24px] text-[13px] leading-[1.5] font-thin text-canvas-mist hover:opacity-75 cursor-pointer"
          >
            <Icon name="device-speaker" size={18} />
            <span className="hidden lg:inline max-w-[110px] truncate">
              {state?.device?.name ?? 'device'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isPreview) setQueueOpen(!isQueueOpen);
            }}
            aria-label="open queue"
            aria-pressed={isQueueOpen}
            className="inline-flex items-center justify-center min-w-[24px] min-h-[24px] text-canvas-mist hover:opacity-75 cursor-pointer"
          >
            <Icon name="queue" size={18} />
          </button>

          <div className="hidden md:flex items-center">
            <VolumeSlider
              volumePercent={state?.device?.volumePercent ?? null}
              supportsVolume={state?.device?.supportsVolume ?? false}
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

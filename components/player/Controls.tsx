'use client';

import type { PlaybackStateDto } from '@/lib/types/spotify-dto';
import { Icon } from '@/components/ui/Icon';

export interface ControlsProps {
  state: PlaybackStateDto | null | undefined;
  isPremium: boolean;
  onPlayPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onToggleShuffle: () => void;
  onSmartShuffle?: () => void;
  smartShufflePending?: boolean;
  onCycleRepeat: () => void;
  surface?: 'carbon' | 'canvas';
  className?: string;
}

/**
 * Enlarged tactile transport playback controls: smart shuffle, shuffle, previous, play/pause, next, repeat.
 * Active shuffle/repeat use a 2px monochrome/amber underline.
 */
export function Controls({
  state,
  isPremium,
  onPlayPause,
  onNext,
  onPrevious,
  onToggleShuffle,
  onSmartShuffle,
  smartShufflePending = false,
  onCycleRepeat,
  surface = 'carbon',
  className = '',
}: ControlsProps) {
  const isPlaying = Boolean(state?.isPlaying);
  const shuffleOn = Boolean(state?.shuffleState);
  const repeatState = state?.repeatState ?? 'off';
  const disallows = state?.disallows ?? {};

  const disabledAll = !isPremium;
  // Never lock out the Pause button while playing (even if Spotify SDK transiently sets disallows.pausing during lag)
  const playPauseDisabled = disabledAll || (!isPlaying && Boolean(disallows.resuming));
  const prevDisabled = disabledAll || Boolean(disallows.skippingPrev);
  const nextDisabled = disabledAll || Boolean(disallows.skippingNext);
  const shuffleDisabled = disabledAll || Boolean(disallows.togglingShuffle);
  const repeatDisabled =
    disabledAll ||
    (Boolean(disallows.togglingRepeatContext) && Boolean(disallows.togglingRepeatTrack));

  const isDark = surface === 'carbon';
  const baseBtn = isDark
    ? 'text-canvas-mist hover:bg-canvas-mist/15 hover:text-amber disabled:text-graphite disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-graphite'
    : 'text-ink-black hover:bg-ink-black/10 disabled:text-graphite-ink disabled:opacity-40 disabled:hover:bg-transparent';
  const activeBar = isDark ? 'bg-amber' : 'bg-ink-black';

  const hasContext = Boolean(state?.context?.uri) && !Boolean(disallows.togglingRepeatContext);
  const repeatLabel =
    repeatState === 'off'
      ? hasContext
        ? 'enable repeat all'
        : 'enable repeat 1 song'
      : repeatState === 'context'
        ? 'enable repeat 1 song'
        : 'disable repeat';
  const repeatTitle =
    repeatState === 'off'
      ? hasContext
        ? 'Repeat All (click twice for Repeat 1)'
        : 'Repeat 1 Song'
      : repeatState === 'context'
        ? 'Repeating All (click for Repeat 1 Song)'
        : 'Repeating 1 Song (click to turn off)';

  return (
    <div
      role="group"
      aria-label="playback controls"
      className={`inline-flex items-center justify-center gap-[14px] sm:gap-[18px] ${className}`.trim()}
    >
      {onSmartShuffle ? (
        <button
          type="button"
          disabled={disabledAll || smartShufflePending}
          aria-label="Winskify smart shuffle (anti-clumping + fresh picks)"
          title="Winskify Smart Shuffle"
          onClick={onSmartShuffle}
          className={`relative inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-[5px] cursor-pointer disabled:cursor-not-allowed transition-colors duration-[120ms] ease-linear ${
            smartShufflePending ? 'text-amber animate-pulse' : baseBtn
          }`}
        >
          <Icon name="sparkles" size={19} />
        </button>
      ) : null}

      <button
        type="button"
        disabled={shuffleDisabled}
        aria-label={shuffleOn ? 'disable shuffle' : 'enable shuffle'}
        aria-pressed={shuffleOn}
        title={shuffleOn ? 'Disable Shuffle' : 'Enable Shuffle'}
        onClick={onToggleShuffle}
        className={`relative inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-[5px] cursor-pointer disabled:cursor-not-allowed transition-colors duration-[120ms] ease-linear ${baseBtn}`}
      >
        <Icon name="shuffle" size={20} />
        {shuffleOn ? (
          <span
            aria-hidden="true"
            className={`absolute bottom-0.5 left-1.5 right-1.5 h-[2px] ${activeBar}`}
          />
        ) : null}
      </button>

      <button
        type="button"
        disabled={prevDisabled}
        aria-label="previous track"
        title="Previous Track"
        onClick={onPrevious}
        className={`inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-[5px] cursor-pointer disabled:cursor-not-allowed transition-colors duration-[120ms] ease-linear ${baseBtn}`}
      >
        <Icon name="previous" size={22} />
      </button>

      <button
        type="button"
        disabled={playPauseDisabled}
        aria-label={isPlaying ? 'pause' : 'play'}
        title={isPlaying ? 'Pause' : 'Play'}
        onClick={onPlayPause}
        className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[6px] border cursor-pointer disabled:cursor-not-allowed transition-colors duration-[120ms] ease-linear ${
          isDark
            ? 'border-canvas-mist/60 bg-canvas-mist text-carbon hover:bg-amber hover:border-amber hover:text-ink-black disabled:opacity-40'
            : 'border-ink-black bg-ink-black text-canvas-mist hover:bg-carbon disabled:opacity-40'
        }`}
      >
        <Icon name={isPlaying ? 'pause' : 'play'} size={22} filled={!isPlaying} />
      </button>

      <button
        type="button"
        disabled={nextDisabled}
        aria-label="next track"
        title="Next Track"
        onClick={onNext}
        className={`inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-[5px] cursor-pointer disabled:cursor-not-allowed transition-colors duration-[120ms] ease-linear ${baseBtn}`}
      >
        <Icon name="next" size={22} />
      </button>

      <button
        type="button"
        disabled={repeatDisabled}
        aria-label={repeatLabel}
        aria-pressed={repeatState !== 'off'}
        title={repeatTitle}
        onClick={onCycleRepeat}
        className={`relative inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-[5px] cursor-pointer disabled:cursor-not-allowed transition-colors duration-[120ms] ease-linear ${
          repeatState === 'track'
            ? isDark
              ? 'text-amber hover:bg-canvas-mist/15'
              : 'text-ink-black hover:bg-ink-black/10'
            : baseBtn
        }`}
      >
        <Icon name={repeatState === 'track' ? 'repeat-one' : 'repeat'} size={20} />
        {repeatState !== 'off' ? (
          <span
            aria-hidden="true"
            className={`absolute bottom-0.5 left-1.5 right-1.5 h-[2px] ${activeBar}`}
          />
        ) : null}
      </button>
    </div>
  );
}

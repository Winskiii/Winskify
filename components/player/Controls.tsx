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
  onCycleRepeat: () => void;
  surface?: 'carbon' | 'canvas';
  className?: string;
}

/**
 * Transport playback controls: shuffle, previous, play/pause, next, repeat.
 * Active shuffle/repeat use a 1px monochrome underline — never color.
 */
export function Controls({
  state,
  isPremium,
  onPlayPause,
  onNext,
  onPrevious,
  onToggleShuffle,
  onCycleRepeat,
  surface = 'carbon',
  className = '',
}: ControlsProps) {
  const isPlaying = Boolean(state?.isPlaying);
  const shuffleOn = Boolean(state?.shuffleState);
  const repeatState = state?.repeatState ?? 'off';
  const disallows = state?.disallows ?? {};

  const disabledAll = !isPremium;
  const playPauseDisabled =
    disabledAll || (isPlaying ? Boolean(disallows.pausing) : Boolean(disallows.resuming));
  const prevDisabled = disabledAll || Boolean(disallows.skippingPrev);
  const nextDisabled = disabledAll || Boolean(disallows.skippingNext);
  const shuffleDisabled = disabledAll || Boolean(disallows.togglingShuffle);
  const repeatDisabled =
    disabledAll ||
    (Boolean(disallows.togglingRepeatContext) && Boolean(disallows.togglingRepeatTrack));

  const isDark = surface === 'carbon';
  const baseBtn = isDark
    ? 'text-canvas-mist hover:opacity-75 disabled:text-graphite disabled:opacity-40'
    : 'text-ink-black hover:opacity-75 disabled:text-graphite-ink disabled:opacity-40';
  const activeBar = isDark ? 'bg-canvas-mist' : 'bg-ink-black';

  const repeatLabel =
    repeatState === 'off'
      ? 'enable repeat context'
      : repeatState === 'context'
        ? 'enable repeat track'
        : 'disable repeat';

  return (
    <div
      role="group"
      aria-label="playback controls"
      className={`inline-flex items-center gap-[15px] ${className}`.trim()}
    >
      <button
        type="button"
        disabled={shuffleDisabled}
        aria-label={shuffleOn ? 'disable shuffle' : 'enable shuffle'}
        aria-pressed={shuffleOn}
        onClick={onToggleShuffle}
        className={`relative inline-flex items-center justify-center min-w-[24px] min-h-[24px] cursor-pointer disabled:cursor-not-allowed transition-opacity duration-[120ms] ease-linear ${baseBtn}`}
      >
        <Icon name="shuffle" size={18} />
        {shuffleOn ? (
          <span
            aria-hidden="true"
            className={`absolute -bottom-1 left-1 right-1 h-[1px] ${activeBar}`}
          />
        ) : null}
      </button>

      <button
        type="button"
        disabled={prevDisabled}
        aria-label="previous track"
        onClick={onPrevious}
        className={`inline-flex items-center justify-center min-w-[24px] min-h-[24px] cursor-pointer disabled:cursor-not-allowed transition-opacity duration-[120ms] ease-linear ${baseBtn}`}
      >
        <Icon name="previous" size={20} />
      </button>

      <button
        type="button"
        disabled={playPauseDisabled}
        aria-label={isPlaying ? 'pause' : 'play'}
        onClick={onPlayPause}
        className={`inline-flex items-center justify-center min-w-[33px] min-h-[33px] border cursor-pointer disabled:cursor-not-allowed transition-opacity duration-[120ms] ease-linear ${
          isDark
            ? 'border-canvas-mist/40 hover:border-canvas-mist'
            : 'border-ink-black/40 hover:border-ink-black'
        } ${baseBtn}`}
      >
        <Icon name={isPlaying ? 'pause' : 'play'} size={18} filled={!isPlaying} />
      </button>

      <button
        type="button"
        disabled={nextDisabled}
        aria-label="next track"
        onClick={onNext}
        className={`inline-flex items-center justify-center min-w-[24px] min-h-[24px] cursor-pointer disabled:cursor-not-allowed transition-opacity duration-[120ms] ease-linear ${baseBtn}`}
      >
        <Icon name="next" size={20} />
      </button>

      <button
        type="button"
        disabled={repeatDisabled}
        aria-label={repeatLabel}
        aria-pressed={repeatState !== 'off'}
        onClick={onCycleRepeat}
        className={`relative inline-flex items-center justify-center min-w-[24px] min-h-[24px] cursor-pointer disabled:cursor-not-allowed transition-opacity duration-[120ms] ease-linear ${baseBtn}`}
      >
        <Icon name={repeatState === 'track' ? 'repeat-one' : 'repeat'} size={18} />
        {repeatState !== 'off' ? (
          <span
            aria-hidden="true"
            className={`absolute -bottom-1 left-1 right-1 h-[1px] ${activeBar}`}
          />
        ) : null}
      </button>
    </div>
  );
}

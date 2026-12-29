'use client';

import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatDuration, formatDurationSpoken } from '@/lib/query/format';

export interface ProgressLineProps {
  progressMs: number;
  durationMs: number;
  disabled?: boolean;
  onSeek?: (positionMs: number) => void;
  surface?: 'carbon' | 'canvas';
  showTimes?: boolean;
  className?: string;
}

/**
 * Hairline 1px playback progress slider with 7×7 square thumb on hover/focus
 * and tabular-numeral mono-label timestamps.
 */
export function ProgressLine({
  progressMs,
  durationMs,
  disabled = false,
  onSeek,
  surface = 'carbon',
  showTimes = true,
  className = '',
}: ProgressLineProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [draggingMs, setDraggingMs] = useState<number | null>(null);

  const safeDuration = Math.max(0, durationMs);
  const currentMs = Math.min(safeDuration, Math.max(0, draggingMs ?? progressMs));
  const percent = safeDuration > 0 ? Math.min(100, Math.max(0, (currentMs / safeDuration) * 100)) : 0;

  const isInteractive = Boolean(onSeek) && !disabled && safeDuration > 0;

  const computeMsFromClientX = useCallback(
    (clientX: number): number => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || safeDuration <= 0) return 0;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      return Math.round(ratio * safeDuration);
    },
    [safeDuration]
  );

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!isInteractive) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraggingMs(computeMsFromClientX(event.clientX));
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (draggingMs === null) return;
    setDraggingMs(computeMsFromClientX(event.clientX));
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (draggingMs === null) return;
    const targetMs = computeMsFromClientX(event.clientX);
    setDraggingMs(null);
    onSeek?.(targetMs);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!isInteractive) return;
    let nextMs: number | null = null;
    if (event.key === 'ArrowRight') nextMs = Math.min(safeDuration, currentMs + 5_000);
    else if (event.key === 'ArrowLeft') nextMs = Math.max(0, currentMs - 5_000);
    else if (event.key === 'PageUp') nextMs = Math.min(safeDuration, currentMs + 15_000);
    else if (event.key === 'PageDown') nextMs = Math.max(0, currentMs - 15_000);
    else if (event.key === 'Home') nextMs = 0;
    else if (event.key === 'End') nextMs = safeDuration;

    if (nextMs !== null) {
      event.preventDefault();
      onSeek?.(nextMs);
    }
  };

  const isDark = surface === 'carbon';
  const trackBg = isDark ? 'bg-graphite/60' : 'bg-steel-gray';
  const elapsedBg = isDark ? 'bg-canvas-mist' : 'bg-ink-black';
  const thumbBg = isDark ? 'bg-canvas-mist' : 'bg-ink-black';
  const timeColor = isDark ? 'text-graphite' : 'text-graphite-ink';

  return (
    <div className={`flex items-center gap-3 w-full ${className}`.trim()}>
      {showTimes ? (
        <span className={`mono-label shrink-0 min-w-[38px] text-right ${timeColor}`}>
          {formatDuration(currentMs)}
        </span>
      ) : null}

      <div
        ref={trackRef}
        role="slider"
        tabIndex={isInteractive ? 0 : -1}
        aria-label="playback position"
        aria-valuemin={0}
        aria-valuemax={safeDuration}
        aria-valuenow={currentMs}
        aria-valuetext={`${formatDurationSpoken(currentMs)} of ${formatDurationSpoken(safeDuration)}`}
        aria-disabled={!isInteractive}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => setDraggingMs(null)}
        onKeyDown={handleKeyDown}
        className={[
          'group relative flex-1 h-[24px] flex items-center select-none touch-none',
          isInteractive ? 'cursor-pointer' : 'cursor-default opacity-60',
        ].join(' ')}
      >
        <div className={`relative w-full h-[1px] ${trackBg}`}>
          <div
            className={`absolute left-0 top-0 h-[1px] ${elapsedBg}`}
            style={{ width: `${percent}%` }}
          />
          {isInteractive ? (
            <div
              aria-hidden="true"
              className={[
                'absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[7px] h-[7px] transition-opacity duration-[120ms] ease-linear',
                thumbBg,
                draggingMs !== null
                  ? 'opacity-100'
                  : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
              ].join(' ')}
              style={{ left: `${percent}%` }}
            />
          ) : null}
        </div>
      </div>

      {showTimes ? (
        <span className={`mono-label shrink-0 min-w-[38px] ${timeColor}`}>
          {formatDuration(safeDuration)}
        </span>
      ) : null}
    </div>
  );
}

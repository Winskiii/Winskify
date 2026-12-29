'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { Icon } from '@/components/ui/Icon';

export interface VolumeSliderProps {
  volumePercent: number | null;
  supportsVolume?: boolean;
  disabled?: boolean;
  onChange: (volumePercent: number) => void;
  surface?: 'carbon' | 'canvas';
  className?: string;
}

const WHEEL_STEP = 5;
const WHEEL_COMMIT_DEBOUNCE_MS = 60;

/**
 * 96px hairline volume slider with mute toggle, pointer drag, keyboard arrows,
 * and mouse scroll-wheel control (scroll up = louder, scroll down = quieter).
 */
export function VolumeSlider({
  volumePercent,
  supportsVolume = true,
  disabled = false,
  onChange,
  surface = 'carbon',
  className = '',
}: VolumeSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const previousNonZeroRef = useRef<number>(
    volumePercent && volumePercent > 0 ? volumePercent : 50
  );
  const [previewVol, setPreviewVol] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isDisabled = disabled || !supportsVolume || volumePercent === null;
  const currentVol = Math.max(0, Math.min(100, Math.round(previewVol ?? volumePercent ?? 0)));

  const latestVolRef = useRef<number>(currentVol);
  latestVolRef.current = currentVol;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const wheelCommitTimerRef = useRef<number | null>(null);

  if (currentVol > 0) {
    previousNonZeroRef.current = currentVol;
  }

  useEffect(() => {
    return () => {
      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
      }
    };
  }, []);

  // Native non-passive wheel listener so scrolling over the volume bar adjusts volume
  // cleanly without scrolling the page behind it.
  useEffect(() => {
    const node = containerRef.current;
    if (!node || isDisabled) return;

    const handleWheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      event.stopPropagation();

      const direction = event.deltaY < 0 ? 1 : -1;
      const next = Math.max(0, Math.min(100, latestVolRef.current + direction * WHEEL_STEP));
      if (next === latestVolRef.current) return;

      latestVolRef.current = next;
      setPreviewVol(next);

      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
      }
      wheelCommitTimerRef.current = window.setTimeout(() => {
        wheelCommitTimerRef.current = null;
        const committed = latestVolRef.current;
        onChangeRef.current(committed);
        setPreviewVol(null);
      }, WHEEL_COMMIT_DEBOUNCE_MS);
    };

    node.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      node.removeEventListener('wheel', handleWheel);
    };
  }, [isDisabled]);

  const computeVolFromClientX = useCallback((clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round(ratio * 100);
  }, []);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (isDisabled) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
    setPreviewVol(computeVolFromClientX(event.clientX));
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setPreviewVol(computeVolFromClientX(event.clientX));
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const target = computeVolFromClientX(event.clientX);
    setIsDragging(false);
    setPreviewVol(null);
    onChange(target);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isDisabled) return;
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = Math.min(100, currentVol + 5);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown')
      next = Math.max(0, currentVol - 5);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = 100;

    if (next !== null) {
      event.preventDefault();
      onChange(next);
    }
  };

  const handleToggleMute = () => {
    if (isDisabled) return;
    if (currentVol > 0) {
      previousNonZeroRef.current = currentVol;
      onChange(0);
    } else {
      onChange(previousNonZeroRef.current || 50);
    }
  };

  const isDark = surface === 'carbon';
  const trackBg = isDark ? 'bg-graphite/60' : 'bg-steel-gray';
  const fillBg = isDark ? 'bg-canvas-mist' : 'bg-ink-black';
  const iconColor = isDark ? 'text-canvas-mist' : 'text-ink-black';

  const iconName =
    currentVol === 0 ? 'volume-mute' : currentVol < 50 ? 'volume-low' : 'volume';

  return (
    <div
      ref={containerRef}
      title={
        isDisabled
          ? 'volume control unavailable on this device'
          : `volume ${currentVol}% (scroll wheel to adjust)`
      }
      className={`inline-flex items-center gap-2 py-1 ${className}`.trim()}
    >
      <button
        type="button"
        disabled={isDisabled}
        onClick={handleToggleMute}
        aria-label={currentVol === 0 ? 'unmute volume' : 'mute volume'}
        title={currentVol === 0 ? 'Unmute Volume' : 'Mute Volume'}
        className={`inline-flex items-center justify-center min-w-[24px] min-h-[24px] ${iconColor} disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer`}
      >
        <Icon name={iconName} size={18} />
      </button>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={isDisabled ? -1 : 0}
        aria-label="volume"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={currentVol}
        aria-valuetext={`${currentVol} percent`}
        aria-disabled={isDisabled}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          setIsDragging(false);
          setPreviewVol(null);
        }}
        onKeyDown={handleKeyDown}
        className={[
          'group relative w-[96px] h-[24px] flex items-center select-none touch-none',
          isDisabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer',
        ].join(' ')}
      >
        <div className={`relative w-full h-[1px] ${trackBg}`}>
          <div
            className={`absolute left-0 top-0 h-[1px] ${fillBg}`}
            style={{ width: `${currentVol}%` }}
          />
          {!isDisabled ? (
            <div
              aria-hidden="true"
              className={[
                'absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[7px] h-[7px] transition-opacity duration-[120ms] ease-linear',
                fillBg,
                isDragging || previewVol !== null
                  ? 'opacity-100'
                  : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
              ].join(' ')}
              style={{ left: `${currentVol}%` }}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

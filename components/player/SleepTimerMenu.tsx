'use client';

import { useEffect, useRef, useState } from 'react';
import {
  usePlayerAction,
  usePlayerRuntime,
} from '@/lib/query/usePlayerState';
import { useToast } from '@/lib/query/useToast';
import { Icon } from '@/components/ui/Icon';
import type { PlaybackStateDto } from '@/lib/types/spotify-dto';

const DURATION_PRESETS = [15, 30, 45, 60] as const;

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export interface SleepTimerMenuProps {
  state: PlaybackStateDto | null | undefined;
  disabled?: boolean;
}

/**
 * Spotify-style Sleep Timer button & upward popover for the Carbon TransportBar.
 * Supports 15 / 30 / 45 / 60 min countdowns and "End of current track".
 */
export function SleepTimerMenu({ state, disabled = false }: SleepTimerMenuProps) {
  const { sleepTimer, setSleepTimer, isPremium } = usePlayerRuntime();
  const { mutatePlayerAction } = usePlayerAction();
  const { showToast } = useToast();

  const [open, setOpen] = useState(false);
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const firedRef = useRef(false);

  const isActive = sleepTimer.mode !== 'off';
  const currentTrackUri = state?.item?.uri ?? null;

  // Close popover on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Duration countdown ticker + auto-pause
  useEffect(() => {
    if (sleepTimer.mode !== 'duration' || !sleepTimer.endsAtMs) {
      setRemainingMs(0);
      return;
    }

    firedRef.current = false;
    const endsAt = sleepTimer.endsAtMs;

    const tick = () => {
      const left = endsAt - Date.now();
      if (left <= 0) {
        if (!firedRef.current) {
          firedRef.current = true;
          setRemainingMs(0);
          setSleepTimer({ mode: 'off', endsAtMs: null, trackUri: null });
          mutatePlayerAction({ action: 'pause' });
          showToast('sleep timer finished — playback paused');
        }
        return;
      }
      setRemainingMs(left);
    };

    tick();
    const id = window.setInterval(tick, 1_000);
    return () => window.clearInterval(id);
  }, [mutatePlayerAction, setSleepTimer, showToast, sleepTimer.endsAtMs, sleepTimer.mode]);

  // End-of-current-track watcher
  useEffect(() => {
    if (sleepTimer.mode !== 'end_of_track' || !sleepTimer.trackUri) return;
    if (currentTrackUri && currentTrackUri !== sleepTimer.trackUri) {
      setSleepTimer({ mode: 'off', endsAtMs: null, trackUri: null });
      mutatePlayerAction({ action: 'pause' });
      showToast('sleep timer finished at end of track — playback paused');
    }
  }, [currentTrackUri, mutatePlayerAction, setSleepTimer, showToast, sleepTimer.mode, sleepTimer.trackUri]);

  const startMinutes = (minutes: number) => {
    const endsAtMs = Date.now() + minutes * 60_000;
    setSleepTimer({ mode: 'duration', endsAtMs, trackUri: null });
    setOpen(false);
    showToast(`sleep timer set for ${minutes} min`);
  };

  const startEndOfTrack = () => {
    if (!currentTrackUri) return;
    setSleepTimer({ mode: 'end_of_track', endsAtMs: null, trackUri: currentTrackUri });
    setOpen(false);
    showToast('sleep timer set for end of current track');
  };

  const cancelTimer = () => {
    setSleepTimer({ mode: 'off', endsAtMs: null, trackUri: null });
    setOpen(false);
    showToast('sleep timer cancelled');
  };

  const isDisabled = disabled || !isPremium;

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        type="button"
        disabled={isDisabled}
        aria-label={isActive ? 'sleep timer active' : 'sleep timer'}
        aria-haspopup="menu"
        aria-expanded={open}
        title={
          sleepTimer.mode === 'duration'
            ? `Sleep Timer: ${formatRemaining(remainingMs)} left`
            : sleepTimer.mode === 'end_of_track'
              ? 'Sleep Timer: Pause at end of track'
              : 'Sleep Timer'
        }
        onClick={() => setOpen((prev) => !prev)}
        className={[
          'inline-flex items-center justify-center gap-1.5 px-1.5 min-w-[34px] min-h-[34px] rounded-[5px] transition-colors duration-[120ms] ease-linear cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
          isActive
            ? 'text-amber bg-canvas-mist/10'
            : 'text-canvas-mist hover:bg-canvas-mist/10 hover:text-amber',
        ].join(' ')}
      >
        <Icon name="moon" size={18} />
        {sleepTimer.mode === 'duration' && remainingMs > 0 ? (
          <span className="mono-label text-[10px] text-amber hidden xl:inline">
            {formatRemaining(remainingMs)}
          </span>
        ) : sleepTimer.mode === 'end_of_track' ? (
          <span className="mono-label text-[10px] text-amber hidden xl:inline">END</span>
        ) : null}
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="sleep timer options"
          className="absolute right-0 bottom-[44px] z-50 w-[210px] rounded-[10px] bg-carbon-elevated border border-canvas-mist/15 text-canvas-mist p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.45)] flex flex-col gap-0.5"
        >
          <p className="px-2.5 py-1 mono-label text-[10px] text-graphite">SLEEP TIMER</p>

          {DURATION_PRESETS.map((mins) => (
            <button
              key={mins}
              type="button"
              role="menuitem"
              onClick={() => startMinutes(mins)}
              className="w-full px-2.5 py-1.5 rounded-[6px] text-left text-[13px] hover:bg-canvas-mist/10 transition-colors cursor-pointer"
            >
              {mins} minutes
            </button>
          ))}

          <button
            type="button"
            role="menuitem"
            disabled={!currentTrackUri}
            onClick={startEndOfTrack}
            className="w-full px-2.5 py-1.5 rounded-[6px] text-left text-[13px] hover:bg-canvas-mist/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            end of current track
          </button>

          {isActive ? (
            <div className="mt-1 pt-1 border-t border-canvas-mist/12">
              <button
                type="button"
                role="menuitem"
                onClick={cancelTimer}
                className="w-full px-2.5 py-1.5 rounded-[6px] text-left text-[13px] text-amber hover:bg-canvas-mist/10 transition-colors cursor-pointer"
              >
                turn off timer
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

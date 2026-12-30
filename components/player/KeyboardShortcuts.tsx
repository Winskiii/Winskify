'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  getNextRepeatState,
  usePlayerAction,
  usePlayerRuntime,
  usePlayerState,
} from '@/lib/query/usePlayerState';
import { useToggleSaved } from '@/lib/query/useSaved';
import { queryKeys } from '@/lib/query/keys';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

/**
 * Global keyboard shortcuts for playback & navigation:
 * - space: play/pause
 * - ← / →: seek ±10s
 * - shift+← / shift+→: previous / next
 * - ↑ / ↓: volume ±5
 * - /: focus search input or navigate to /search
 * - l: save/unsave current item
 * - q: toggle queue modal
 * Ignored when focus is inside input/textarea/select/contentEditable or when disabled in preferences.
 */
export function KeyboardShortcuts() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    keyboardShortcuts,
    isPremium,
    isQueueOpen,
    setQueueOpen,
  } = usePlayerRuntime();
  const { data: state } = usePlayerState({ enabled: keyboardShortcuts });
  const { mutatePlayerAction } = usePlayerAction();
  const { toggleSaved } = useToggleSaved();

  useEffect(() => {
    if (!keyboardShortcuts) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;

      // Do not hijack space/arrows when a modal dialog is open
      if (document.querySelector('[role="dialog"]')) {
        if (event.key.toLowerCase() === 'q' && isQueueOpen) {
          event.preventDefault();
          setQueueOpen(false);
        }
        return;
      }

      const key = event.key;

      if (key === '/') {
        event.preventDefault();
        const searchInput = document.querySelector<HTMLInputElement>(
          'input[data-search-input="true"], input[type="search"]'
        );
        if (searchInput) {
          searchInput.focus();
          searchInput.select();
        } else {
          router.push('/search');
        }
        return;
      }

      if (key.toLowerCase() === 'q') {
        event.preventDefault();
        setQueueOpen(!isQueueOpen);
        return;
      }

      if (key.toLowerCase() === 'l') {
        const currentUri = state?.item?.uri;
        if (currentUri) {
          event.preventDefault();
          const currentlySaved = Boolean(
            queryClient.getQueryData<boolean>(queryKeys.library.contains(currentUri))
          );
          toggleSaved({
            uri: currentUri,
            currentlySaved,
            label: state?.item?.name,
          });
        }
        return;
      }

      if (!isPremium) return;

      if (key === ' ') {
        // Avoid colliding with focused button/link activation
        if (
          event.target instanceof HTMLElement &&
          (event.target.tagName === 'BUTTON' || event.target.tagName === 'A')
        ) {
          return;
        }
        event.preventDefault();
        mutatePlayerAction({ action: state?.isPlaying ? 'pause' : 'play' });
        return;
      }

      if (key.toLowerCase() === 'r') {
        event.preventDefault();
        mutatePlayerAction({ action: 'repeat', state: getNextRepeatState(state) });
        return;
      }

      if (key === 'ArrowRight') {
        event.preventDefault();
        if (event.shiftKey) {
          mutatePlayerAction({ action: 'next' });
        } else if (state?.item) {
          const livePos = state.isPlaying
            ? Math.min(
                state.item.durationMs,
                (state.progressMs ?? 0) + Math.max(0, Date.now() - state.timestamp)
              )
            : (state.progressMs ?? 0);
          const nextPos = Math.min(state.item.durationMs, livePos + 10_000);
          mutatePlayerAction({ action: 'seek', positionMs: nextPos });
        }
        return;
      }

      if (key === 'ArrowLeft') {
        event.preventDefault();
        if (event.shiftKey) {
          mutatePlayerAction({ action: 'previous' });
        } else if (state?.item) {
          const livePos = state.isPlaying
            ? Math.min(
                state.item.durationMs,
                (state.progressMs ?? 0) + Math.max(0, Date.now() - state.timestamp)
              )
            : (state.progressMs ?? 0);
          const nextPos = Math.max(0, livePos - 10_000);
          mutatePlayerAction({ action: 'seek', positionMs: nextPos });
        }
        return;
      }

      if (key === 'ArrowUp' || key === 'ArrowDown') {
        if (!state?.device?.supportsVolume || state.device.volumePercent === null) return;
        event.preventDefault();
        const delta = key === 'ArrowUp' ? 5 : -5;
        const nextVol = Math.max(0, Math.min(100, state.device.volumePercent + delta));
        mutatePlayerAction({ action: 'volume', volumePercent: nextVol });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    keyboardShortcuts,
    isPremium,
    isQueueOpen,
    setQueueOpen,
    state,
    mutatePlayerAction,
    toggleSaved,
    queryClient,
    router,
  ]);

  return null;
}

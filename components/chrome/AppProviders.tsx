'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { getQueryClient } from '@/lib/query/client';
import { subscribeReauthRequired } from '@/lib/query/api';
import { PlayerRuntimeProvider } from '@/lib/query/usePlayerState';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { Modal } from '@/components/ui/Modal';
import { WarningTriangle } from '@/components/ui/WarningTriangle';
import { WebPlayerProvider } from '@/components/player/WebPlayerProvider';
import { KeyboardShortcuts } from '@/components/player/KeyboardShortcuts';
import { DevicePicker } from '@/components/player/DevicePicker';
import { QueueModal } from '@/components/player/QueuePanel';
import { LyricsModal } from '@/components/player/LyricsModal';
import { OfflineBanner } from '@/components/chrome/OfflineBanner';
import type { UserPreferencesDto } from '@/lib/types/spotify-dto';

export interface AppProvidersProps {
  children: ReactNode;
  isPremium?: boolean;
  currentUserId?: string | null;
  nonce?: string;
  preferences?: Partial<
    Pick<UserPreferencesDto, 'legibilityMode' | 'reduceMotion' | 'keyboardShortcuts'>
  >;
}

/**
 * Root client provider stack for authenticated app routes.
 * Wires TanStack Query, Toasts, PlayerRuntime, Web Playback SDK, KeyboardShortcuts,
 * global Reauth overlay (amber warning triangle), OfflineBanner, DevicePicker, and QueueModal.
 */
export function AppProviders({
  children,
  isPremium = false,
  currentUserId = null,
  nonce,
  preferences,
}: AppProvidersProps) {
  const [queryClient] = useState(() => getQueryClient());
  const [reauthMessage, setReauthMessage] = useState<string | null>(null);

  const legibilityMode = Boolean(preferences?.legibilityMode);
  const reduceMotion = Boolean(preferences?.reduceMotion);
  const keyboardShortcuts = preferences?.keyboardShortcuts ?? true;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (legibilityMode) {
      document.documentElement.dataset.legible = 'true';
    } else {
      delete document.documentElement.dataset.legible;
    }
  }, [legibilityMode]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (reduceMotion) {
      document.documentElement.dataset.reduceMotion = 'true';
    } else {
      delete document.documentElement.dataset.reduceMotion;
    }
  }, [reduceMotion]);

  useEffect(() => {
    return subscribeReauthRequired((msg) => {
      setReauthMessage(
        msg?.trim() || 'your spotify connection expired. reconnect to continue.'
      );
    });
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider aboveTransportBar>
        <PlayerRuntimeProvider
          isPremium={isPremium}
          reduceMotion={reduceMotion}
          keyboardShortcuts={keyboardShortcuts}
          currentUserId={currentUserId}
        >
          <WebPlayerProvider nonce={nonce}>
            <OfflineBanner />
            <KeyboardShortcuts />
            {children}
            <DevicePicker />
            <QueueModal />
            <LyricsModal />

            <Modal
              open={reauthMessage !== null}
              onClose={() => setReauthMessage(null)}
              title="reconnect spotify"
              dismissible={false}
              maxWidthClassName="max-w-[440px]"
            >
              <div className="flex flex-col items-start gap-[15px]">
                <WarningTriangle size="lg" glyph="hand" label="reauthentication required" />
                <p className="text-[13px] leading-[1.5] font-thin text-ink-black">
                  {reauthMessage}
                </p>
                <div className="flex items-center gap-[15px] pt-2">
                  <a
                    href="/api/auth/login"
                    className="inline-flex items-center justify-center px-4 py-2 min-h-[33px] bg-ink-black text-canvas-mist text-[13px] leading-[1.5] font-light hover:bg-carbon"
                  >
                    reconnect spotify
                  </a>
                </div>
              </div>
            </Modal>
          </WebPlayerProvider>
        </PlayerRuntimeProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { AppProviders } from '@/components/chrome/AppProviders';
import { TopNav } from '@/components/chrome/TopNav';
import { ExpiryBanner } from '@/components/chrome/ExpiryBanner';
import { Footer } from '@/components/chrome/Footer';
import { ScrollToTopButton } from '@/components/chrome/ScrollToTopButton';
import { TransportBar } from '@/components/chrome/TransportBar';
import type {
  CapabilityMap,
  UserPreferencesDto,
  UserProfileDto,
} from '@/lib/types/spotify-dto';

export const PREFERENCES_UPDATED_EVENT = 'wjs:preferences-updated';

export function dispatchPreferencesUpdated(prefs: UserPreferencesDto): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<UserPreferencesDto>(PREFERENCES_UPDATED_EVENT, {
      detail: prefs,
    })
  );
}

export interface AppShellClientProps {
  children: ReactNode;
  nonce?: string;
  profile: UserProfileDto;
  initialPreferences: UserPreferencesDto;
  capabilities: CapabilityMap;
}

export function AppShellClient({
  children,
  nonce,
  profile,
  initialPreferences,
}: AppShellClientProps) {
  const [preferences, setPreferences] = useState<UserPreferencesDto>(initialPreferences);

  useEffect(() => {
    setPreferences(initialPreferences);
  }, [initialPreferences]);

  useEffect(() => {
    const onPrefsUpdated = (event: Event) => {
      const custom = event as CustomEvent<UserPreferencesDto>;
      if (custom.detail) {
        setPreferences(custom.detail);
      }
    };
    window.addEventListener(PREFERENCES_UPDATED_EVENT, onPrefsUpdated);
    return () => {
      window.removeEventListener(PREFERENCES_UPDATED_EVENT, onPrefsUpdated);
    };
  }, []);

  // Immediately mirror data-legible & data-reduce-motion onto <html>
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (preferences.legibilityMode) {
      document.documentElement.dataset.legible = 'true';
    } else {
      delete document.documentElement.dataset.legible;
    }
    if (preferences.reduceMotion) {
      document.documentElement.dataset.reduceMotion = 'true';
    } else {
      delete document.documentElement.dataset.reduceMotion;
    }
  }, [preferences.legibilityMode, preferences.reduceMotion]);

  return (
    <AppProviders
      nonce={nonce}
      isPremium={profile.isPremium}
      currentUserId={profile.spotifyUserId}
      preferences={{
        legibilityMode: preferences.legibilityMode,
        reduceMotion: preferences.reduceMotion,
        keyboardShortcuts: preferences.keyboardShortcuts,
      }}
    >
      <div className="min-h-screen flex flex-col bg-canvas-mist text-ink-black">
        <TopNav variant="app" />
        <ExpiryBanner
          expiresAt={profile.refreshTokenExpiresAt}
          expiringSoon={profile.refreshTokenExpiringSoon}
        />
        <main className="flex-1 flex flex-col">{children}</main>
        <ScrollToTopButton aboveTransportBar />
        <Footer withTransportBar />
        <TransportBar />
      </div>
    </AppProviders>
  );
}

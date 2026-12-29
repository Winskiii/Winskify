import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { requirePageUser } from '@/lib/auth/require-user';
import { getCapabilities } from '@/lib/db/capabilities';
import { getPreferences } from '@/lib/db/preferences';
import { getFullUserProfile } from '@/lib/spotify/endpoints/me';
import type { UserPreferencesDto } from '@/lib/types/spotify-dto';
import { AppShellClient } from '@/app/(app)/_components/AppShellClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AuthenticatedAppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const ctx = await requirePageUser('/dashboard');

  const [profile, rawPrefs, capabilities, hdrs] = await Promise.all([
    getFullUserProfile(ctx.userId),
    getPreferences(ctx.userId),
    getCapabilities(),
    headers(),
  ]);

  const initialPreferences: UserPreferencesDto = {
    defaultTimeRange: rawPrefs.default_time_range,
    legibilityMode: rawPrefs.legibility_mode,
    reduceMotion: rawPrefs.reduce_motion,
    keyboardShortcuts: rawPrefs.keyboard_shortcuts,
    snapshotsEnabled: rawPrefs.snapshots_enabled,
    analyticsConsent: rawPrefs.analytics_consent,
  };

  const nonce = hdrs.get('x-nonce') ?? undefined;

  return (
    <AppShellClient
      nonce={nonce}
      profile={profile}
      initialPreferences={initialPreferences}
      capabilities={capabilities}
    >
      {children}
    </AppShellClient>
  );
}

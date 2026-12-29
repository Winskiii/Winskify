import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth/require-user';
import { getPreferences } from '@/lib/db/preferences';
import { listSessions } from '@/lib/db/sessions';
import { getOrCreatePublicShare } from '@/lib/db/shares';
import { getEnv } from '@/lib/env';
import { getFullUserProfile } from '@/lib/spotify/endpoints/me';
import type {
  PublicShareConfigDto,
  SessionInfoDto,
  UserPreferencesDto,
} from '@/lib/types/spotify-dto';
import { SettingsClient } from '@/app/(app)/settings/_components/SettingsClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'settings — wjs / spotify',
  robots: { index: false, follow: false },
};

export default async function SettingsPage() {
  const ctx = await requirePageUser('/settings');

  const [profile, rawPrefs, rawSessions, rawShare] = await Promise.all([
    getFullUserProfile(ctx.userId),
    getPreferences(ctx.userId),
    listSessions(ctx.userId),
    getOrCreatePublicShare(ctx.userId),
  ]);

  const initialPreferences: UserPreferencesDto = {
    defaultTimeRange: rawPrefs.default_time_range,
    legibilityMode: rawPrefs.legibility_mode,
    reduceMotion: rawPrefs.reduce_motion,
    keyboardShortcuts: rawPrefs.keyboard_shortcuts,
    snapshotsEnabled: rawPrefs.snapshots_enabled,
    analyticsConsent: rawPrefs.analytics_consent,
  };

  const initialSessions: SessionInfoDto[] = rawSessions.map((row) => ({
    id: row.id,
    deviceLabel: row.device_label,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    idleExpiresAt: row.idle_expires_at,
    absoluteExpiresAt: row.absolute_expires_at,
    isCurrent: row.id === ctx.sessionId,
  }));

  const siteUrl = getEnv().NEXT_PUBLIC_SITE_URL.replace(/\/+$/, '');
  const initialShare: PublicShareConfigDto = {
    enabled: rawShare.enabled,
    shareToken: rawShare.share_token,
    shareUrl: `${siteUrl}/share/${rawShare.share_token}`,
    headline: rawShare.headline,
    showNowPlaying: rawShare.show_now_playing,
    showRecent: rawShare.show_recent,
    showTopTracks: rawShare.show_top_tracks,
    showTopArtists: rawShare.show_top_artists,
    showPlaylists: rawShare.show_playlists,
    defaultTimeRange: rawShare.default_time_range,
    updatedAt: rawShare.updated_at,
  };

  return (
    <SettingsClient
      profile={profile}
      initialPreferences={initialPreferences}
      initialSessions={initialSessions}
      initialShare={initialShare}
    />
  );
}

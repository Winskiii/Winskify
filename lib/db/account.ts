import 'server-only';
import { getDbClient } from '@/lib/db/client';
import { clearCredentialsCache, getCredentials } from '@/lib/db/credentials';
import { clearPreferencesCache, getPreferences } from '@/lib/db/preferences';
import { clearSessionCacheForUser } from '@/lib/db/sessions';
import { getPublicShareByUserId } from '@/lib/db/shares';
import { listSnapshots } from '@/lib/db/snapshots';
import { clearUserCache, getUser } from '@/lib/db/users';

const REFRESH_TOKEN_LIFETIME_DAYS = 180;

export interface AccountExportPayload {
  exported_at: string;
  user: {
    spotify_user_id: string;
    display_name: string | null;
    email: string | null;
    country: string | null;
    product: string | null;
    created_at: string;
    last_login_at: string | null;
  } | null;
  preferences: {
    default_time_range: string;
    legibility_mode: boolean;
    reduce_motion: boolean;
    keyboard_shortcuts: boolean;
    snapshots_enabled: boolean;
    analytics_consent: boolean;
  };
  public_share: {
    enabled: boolean;
    headline: string | null;
    show_now_playing: boolean;
    show_recent: boolean;
    show_top_tracks: boolean;
    show_top_artists: boolean;
    show_playlists: boolean;
    default_time_range: string;
    updated_at: string;
  } | null;
  sessions: Array<{
    device_label: string | null;
    created_at: string;
    last_seen_at: string;
    revoked_at: string | null;
  }>;
  snapshots: Array<{
    item_type: string;
    time_range: string;
    captured_on: string;
    items: Array<{ id: string; rank: number }>;
  }>;
  spotify_connection: {
    granted_scopes: string[];
    refresh_token_expires_on: string;
  } | null;
}

/**
 * Exports all stored user data as JSON, explicitly excluding token ciphertexts, session hashes,
 * IP hashes, and share tokens.
 */
export async function exportUserData(userId: string): Promise<AccountExportPayload> {
  const db = getDbClient();

  const [user, prefs, share, creds, snapshots, sessionsRes] = await Promise.all([
    getUser(userId),
    getPreferences(userId),
    getPublicShareByUserId(userId),
    getCredentials(userId),
    listSnapshots(userId),
    db
      .from('sessions')
      .select('device_label, created_at, last_seen_at, revoked_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
  ]);

  if (sessionsRes.error) {
    throw new Error(`Failed to export sessions: ${sessionsRes.error.message}`);
  }

  let spotifyConnection: AccountExportPayload['spotify_connection'] = null;
  if (creds) {
    const issuedMs = Date.parse(creds.refresh_token_issued_at);
    const expiresOn = new Date(issuedMs + REFRESH_TOKEN_LIFETIME_DAYS * 86_400_000)
      .toISOString()
      .slice(0, 10);
    spotifyConnection = {
      granted_scopes: creds.granted_scopes,
      refresh_token_expires_on: expiresOn,
    };
  }

  return {
    exported_at: new Date().toISOString(),
    user: user
      ? {
          spotify_user_id: user.spotify_user_id,
          display_name: user.display_name,
          email: user.email,
          country: user.country,
          product: user.product,
          created_at: user.created_at,
          last_login_at: user.last_login_at,
        }
      : null,
    preferences: {
      default_time_range: prefs.default_time_range,
      legibility_mode: prefs.legibility_mode,
      reduce_motion: prefs.reduce_motion,
      keyboard_shortcuts: prefs.keyboard_shortcuts,
      snapshots_enabled: prefs.snapshots_enabled,
      analytics_consent: prefs.analytics_consent,
    },
    public_share: share
      ? {
          enabled: share.enabled,
          headline: share.headline,
          show_now_playing: share.show_now_playing,
          show_recent: share.show_recent,
          show_top_tracks: share.show_top_tracks,
          show_top_artists: share.show_top_artists,
          show_playlists: share.show_playlists,
          default_time_range: share.default_time_range,
          updated_at: share.updated_at,
        }
      : null,
    sessions: (sessionsRes.data ?? []).map((s) => ({
      device_label: (s as { device_label: string | null }).device_label,
      created_at: (s as { created_at: string }).created_at,
      last_seen_at: (s as { last_seen_at: string }).last_seen_at,
      revoked_at: (s as { revoked_at: string | null }).revoked_at,
    })),
    snapshots: snapshots.map((snap) => ({
      item_type: snap.item_type,
      time_range: snap.time_range,
      captured_on: snap.captured_on,
      items: snap.items,
    })),
    spotify_connection: spotifyConnection,
  };
}

export async function deleteUserData(userId: string): Promise<void> {
  const db = getDbClient();
  const { error } = await db.rpc('delete_user_data', { p_user_id: userId });
  if (error) {
    throw new Error(`Failed to delete user data: ${error.message}`);
  }
  clearSessionCacheForUser(userId);
  clearCredentialsCache(userId);
  clearPreferencesCache(userId);
  clearUserCache(userId);
}

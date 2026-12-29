import 'server-only';
import type { CapabilityName, CapabilityStatus, TimeRange } from '@/lib/types/spotify-dto';

export type { CapabilityName, CapabilityStatus, TimeRange };

export type AuditEventType =
  | 'login'
  | 'login_denied'
  | 'logout'
  | 'session_revoked'
  | 'sessions_revoked_all'
  | 'oauth_state_invalid'
  | 'token_refresh_failed'
  | 'reauth_required'
  | 'playlist_created'
  | 'playlist_cover_uploaded'
  | 'data_exported'
  | 'account_deleted'
  | 'rate_limited'
  | 'csrf_blocked'
  | 'share_updated'
  | 'share_token_rotated';

export interface AppUser {
  id: string;
  spotify_user_id: string;
  display_name: string | null;
  email: string | null;
  country: string | null;
  product: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

export interface SpotifyCredentials {
  user_id: string;
  access_token_enc: string;
  access_token_expires_at: string;
  refresh_token_enc: string;
  refresh_token_issued_at: string;
  granted_scopes: string[];
  key_version: number;
  refresh_lock_until: string | null;
  updated_at: string;
}

export interface SessionRow {
  id: string;
  user_id: string;
  device_label: string | null;
  created_at: string;
  last_seen_at: string;
  idle_expires_at: string;
  absolute_expires_at: string;
  revoked_at: string | null;
}

export interface ResolvedSession {
  session_id: string;
  user_id: string;
  spotify_user_id: string;
}

export interface UserPreferences {
  user_id: string;
  default_time_range: TimeRange;
  legibility_mode: boolean;
  reduce_motion: boolean;
  keyboard_shortcuts: boolean;
  snapshots_enabled: boolean;
  analytics_consent: boolean;
  updated_at: string;
}

export interface PublicShareRow {
  user_id: string;
  enabled: boolean;
  share_token: string;
  headline: string | null;
  show_now_playing: boolean;
  show_recent: boolean;
  show_top_tracks: boolean;
  show_top_artists: boolean;
  show_playlists: boolean;
  default_time_range: TimeRange;
  updated_at: string;
}

export interface TopItemSnapshot {
  id: number;
  user_id: string;
  item_type: 'track' | 'artist';
  time_range: TimeRange;
  captured_on: string;
  items: { id: string; rank: number }[];
}

export interface EndpointCapabilityRow {
  capability: string;
  status: CapabilityStatus;
  last_http_status: number | null;
  checked_at: string;
}

// Spotify OAuth scope definitions (TRD §3.1, PRD §4).
// `app-remote-control` is mobile-only and is NEVER requested.

export const BASE_SPOTIFY_SCOPES = [
  'user-read-private',
  'user-read-email',
  'user-top-read',
  'user-read-recently-played',
  'user-read-playback-state',
  'user-read-currently-playing',
  'user-modify-playback-state',
  'streaming',
  'user-read-playback-position',
  'user-library-read',
  'user-library-modify',
  'user-follow-read',
  'user-follow-modify',
  'playlist-read-private',
  'playlist-read-collaborative',
  'playlist-modify-public',
  'playlist-modify-private',
  'ugc-image-upload',
] as const;

export const EXTRA_SPOTIFY_SCOPES = [
  'playlist-read',
  'playlist-modify',
  'user-modify',
] as const;

export type BaseSpotifyScope = (typeof BASE_SPOTIFY_SCOPES)[number];
export type ExtraSpotifyScope = (typeof EXTRA_SPOTIFY_SCOPES)[number];
export type SpotifyScope = BaseSpotifyScope | ExtraSpotifyScope;

export function getRequestedScopes(includeExtra = false): string[] {
  return includeExtra
    ? [...BASE_SPOTIFY_SCOPES, ...EXTRA_SPOTIFY_SCOPES]
    : [...BASE_SPOTIFY_SCOPES];
}

export function getRequestedScopesString(includeExtra = false): string {
  return getRequestedScopes(includeExtra).join(' ');
}

export function hasScope(grantedScopes: readonly string[], requiredScope: string): boolean {
  return grantedScopes.includes(requiredScope);
}

import 'server-only';
import { z } from 'zod';

/**
 * Strict Spotify ID and URI regexes (TRD §5, Security Bible SB-1 & SB-14).
 */
export const SPOTIFY_ID_REGEX = /^[0-9A-Za-z]{22}$/;
export const SPOTIFY_URI_REGEX =
  /^spotify:(track|episode|album|artist|playlist|show|audiobook):[0-9A-Za-z]{22}$/;
export const SPOTIFY_PLAYABLE_URI_REGEX = /^spotify:(track|episode):[0-9A-Za-z]{22}$/;
export const SPOTIFY_CONTEXT_URI_REGEX =
  /^spotify:(album|artist|playlist|show|audiobook):[0-9A-Za-z]{22}$/;
export const SPOTIFY_USER_ID_REGEX = /^[A-Za-z0-9._-]{1,64}$/;
export const SPOTIFY_DEVICE_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;
export const SPOTIFY_SNAPSHOT_ID_REGEX = /^[A-Za-z0-9+/=_-]{1,128}$/;
export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SpotifyUriType =
  | 'track'
  | 'episode'
  | 'album'
  | 'artist'
  | 'playlist'
  | 'show'
  | 'audiobook';

export const spotifyIdSchema = z
  .string()
  .regex(SPOTIFY_ID_REGEX, 'Must be a valid 22-character Spotify base62 ID');

export const spotifyUriSchema = z
  .string()
  .regex(SPOTIFY_URI_REGEX, 'Must be a valid Spotify URI');

export const spotifyPlayableUriSchema = z
  .string()
  .regex(SPOTIFY_PLAYABLE_URI_REGEX, 'Must be a valid Spotify track or episode URI');

export const spotifyContextUriSchema = z
  .string()
  .regex(SPOTIFY_CONTEXT_URI_REGEX, 'Must be a valid Spotify context URI');

export const spotifyUserIdSchema = z
  .string()
  .regex(SPOTIFY_USER_ID_REGEX, 'Must be a valid Spotify user ID');

export const spotifyDeviceIdSchema = z
  .string()
  .regex(SPOTIFY_DEVICE_ID_REGEX, 'Must be a valid Spotify device ID');

export const spotifySnapshotIdSchema = z
  .string()
  .regex(SPOTIFY_SNAPSHOT_ID_REGEX, 'Must be a valid Spotify snapshot ID');

export const uuidSchema = z.string().regex(UUID_REGEX, 'Must be a valid UUID');

export const timeRangeSchema = z.enum(['short_term', 'medium_term', 'long_term']);

export function isSpotifyId(value: string): boolean {
  return SPOTIFY_ID_REGEX.test(value);
}

export function isSpotifyUri(value: string): boolean {
  return SPOTIFY_URI_REGEX.test(value);
}

export function isSpotifyUserId(value: string): boolean {
  return SPOTIFY_USER_ID_REGEX.test(value);
}

export function isSpotifyDeviceId(value: string): boolean {
  return SPOTIFY_DEVICE_ID_REGEX.test(value);
}

export function isSpotifySnapshotId(value: string): boolean {
  return SPOTIFY_SNAPSHOT_ID_REGEX.test(value);
}

export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function parseSpotifyUri(
  uri: string
): { type: SpotifyUriType; id: string } | null {
  const match = SPOTIFY_URI_REGEX.exec(uri);
  if (!match) return null;
  const type = match[1] as SpotifyUriType;
  const id = uri.slice(uri.lastIndexOf(':') + 1);
  if (!isSpotifyId(id)) return null;
  return { type, id };
}

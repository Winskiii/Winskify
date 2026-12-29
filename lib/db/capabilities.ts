import 'server-only';
import { getDbClient } from '@/lib/db/client';
import type { CapabilityMap, CapabilityName, CapabilityStatus } from '@/lib/types/spotify-dto';
import type { EndpointCapabilityRow } from '@/lib/db/types';

const DEFAULT_CAPABILITIES: CapabilityMap = {
  artistTopTracks: 'unknown',
  libraryUnified: 'unknown',
  libraryLegacy: 'unknown',
  followArtists: 'unknown',
  followPlaylists: 'unknown',
  playlistCover: 'unknown',
  audiobooks: 'unknown',
  episodes: 'unknown',
  queue: 'unknown',
  recentlyPlayed: 'unknown',
  topItems: 'unknown',
  search: 'unknown',
  webPlayback: 'unknown',
};

const CACHE_TTL_MS = 60_000;
let cachedCapabilities: { map: CapabilityMap; expiresAt: number } | null = null;

/**
 * Returns global (non-user-scoped) Spotify API capability statuses, cached in memory for 60s.
 */
export async function getCapabilities(): Promise<CapabilityMap> {
  if (cachedCapabilities && cachedCapabilities.expiresAt > Date.now()) {
    return { ...cachedCapabilities.map };
  }

  const map: CapabilityMap = { ...DEFAULT_CAPABILITIES };

  try {
    const db = getDbClient();
    const { data, error } = await db
      .from('endpoint_capabilities')
      .select('capability, status, last_http_status, checked_at');

    if (!error && Array.isArray(data)) {
      for (const row of data as EndpointCapabilityRow[]) {
        if (Object.prototype.hasOwnProperty.call(map, row.capability)) {
          map[row.capability as CapabilityName] = row.status;
        }
      }
    }
  } catch {
    // Return defaults gracefully if DB is unreachable during local mock/dev
  }

  cachedCapabilities = { map, expiresAt: Date.now() + CACHE_TTL_MS };
  return { ...map };
}

export async function markCapability(
  capability: CapabilityName,
  status: CapabilityStatus,
  lastHttpStatus: number | null
): Promise<void> {
  const db = getDbClient();
  const { error } = await db.from('endpoint_capabilities').upsert(
    {
      capability,
      status,
      last_http_status: lastHttpStatus,
      checked_at: new Date().toISOString(),
    },
    { onConflict: 'capability' }
  );

  if (error) {
    throw new Error(`Failed to mark capability ${capability}: ${error.message}`);
  }

  if (cachedCapabilities) {
    cachedCapabilities.map[capability] = status;
  }
}

export function clearCapabilitiesCacheForTest(): void {
  cachedCapabilities = null;
}

import 'server-only';
import { getDbClient } from '@/lib/db/client';
import type { RecentPlayDto, TimeRange } from '@/lib/types/spotify-dto';

export interface ArchivedPlayRecord {
  playedAt: string;
  trackId: string;
  trackName: string;
  trackUri: string;
  artistId: string;
  artistName: string;
  durationMs: number;
}

const WINDOW_DAYS: Record<TimeRange, number> = {
  short_term: 28,
  medium_term: 180,
  long_term: 365,
};

export function getRangeWindowDays(range: TimeRange): number {
  return WINDOW_DAYS[range];
}

// Short cooldown if the optional 0003_listening_history migration hasn't been applied yet
let tableMissingUntilMs = 0;

function isMissingTableError(message: string | undefined): boolean {
  if (!message) return false;
  return /listening_history.*does not exist|relation .*listening_history|Could not find the table .*listening_history/i.test(
    message
  );
}

/**
 * Idempotently archives timestamped Spotify plays into `public.listening_history`.
 * Fails silently if the optional migration has not been applied yet.
 */
export async function recordRecentPlays(
  userId: string,
  plays: readonly RecentPlayDto[]
): Promise<void> {
  if (process.env.NODE_ENV === 'test' || plays.length === 0) return;
  if (Date.now() < tableMissingUntilMs) return;

  const rows = plays
    .filter((p) => Boolean(p.playedAt && p.track?.uri))
    .map((p) => ({
      user_id: userId,
      played_at: p.playedAt,
      track_id: (p.track.id || p.track.uri).slice(0, 64),
      track_name: (p.track.name || 'Unknown Track').slice(0, 300),
      track_uri: p.track.uri.slice(0, 200),
      artist_id: (p.track.artists[0]?.id ?? '').slice(0, 64),
      artist_name: (p.track.artists[0]?.name ?? 'Unknown Artist').slice(0, 300),
      duration_ms: Math.max(0, Math.min(86_400_000, Math.trunc(p.track.durationMs || 0))),
    }));

  if (rows.length === 0) return;

  try {
    const db = getDbClient();
    const { error } = await db
      .from('listening_history')
      .upsert(rows, { onConflict: 'user_id,played_at', ignoreDuplicates: true });

    if (error && isMissingTableError(error.message)) {
      tableMissingUntilMs = Date.now() + 5 * 60_000;
    }
  } catch {
    // Never interrupt user-facing Spotify responses on background archival failure
  }
}

/**
 * Queries archived timestamped plays for `userId` within the selected Spotify time range
 * (short_term = 28d, medium_term = 180d, long_term = 365d).
 */
export async function getArchivedPlaysForRange(
  userId: string,
  range: TimeRange
): Promise<{ available: boolean; items: ArchivedPlayRecord[] }> {
  if (process.env.NODE_ENV === 'test' || Date.now() < tableMissingUntilMs) {
    return { available: false, items: [] };
  }

  const days = WINDOW_DAYS[range];
  const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  try {
    const db = getDbClient();
    const { data, error } = await db
      .from('listening_history')
      .select('played_at, track_id, track_name, track_uri, artist_id, artist_name, duration_ms')
      .eq('user_id', userId)
      .gte('played_at', sinceIso)
      .order('played_at', { ascending: false })
      .limit(2500);

    if (error) {
      if (isMissingTableError(error.message)) {
        tableMissingUntilMs = Date.now() + 5 * 60_000;
      }
      return { available: false, items: [] };
    }

    const items: ArchivedPlayRecord[] = (data ?? []).map((row) => ({
      playedAt: String(row.played_at),
      trackId: String(row.track_id),
      trackName: String(row.track_name),
      trackUri: String(row.track_uri),
      artistId: String(row.artist_id ?? ''),
      artistName: String(row.artist_name),
      durationMs: Number(row.duration_ms ?? 0),
    }));

    return { available: true, items };
  } catch {
    return { available: false, items: [] };
  }
}

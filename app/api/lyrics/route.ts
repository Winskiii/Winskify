import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/require-user';
import { enforceRateLimit, jsonNoStore, toErrorResponse } from '@/lib/spotify/errors';
import type { LyricLineDto, LyricsResponseDto } from '@/lib/types/spotify-dto';

export const dynamic = 'force-dynamic';

const LRCLIB_GET_URL = 'https://lrclib.net/api/get';
const LRCLIB_SEARCH_URL = 'https://lrclib.net/api/search';
const REQUEST_TIMEOUT_MS = 4_000;
const LYRICS_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_CACHE_ENTRIES = 300;

const querySchema = z
  .object({
    track: z.string().trim().min(1).max(200),
    artist: z.string().trim().min(1).max(200),
    album: z.string().trim().max(200).optional(),
    durationMs: z.coerce.number().int().min(0).max(86_400_000).optional(),
  })
  .strict();

const lrcLibRecordSchema = z.object({
  trackName: z.string().optional(),
  artistName: z.string().optional(),
  instrumental: z.boolean().optional(),
  plainLyrics: z.string().nullable().optional(),
  syncedLyrics: z.string().nullable().optional(),
});

const lyricsCache = new Map<string, { value: LyricsResponseDto; expiresAtMs: number }>();

function parseSyncedLrc(raw: string | null | undefined): LyricLineDto[] {
  if (!raw) return [];
  const lines: LyricLineDto[] = [];
  const regex = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/;

  for (const row of raw.split(/\r?\n/)) {
    const match = regex.exec(row.trim());
    if (!match) continue;
    const min = Number.parseInt(match[1] ?? '0', 10);
    const sec = Number.parseInt(match[2] ?? '0', 10);
    const fracRaw = match[3] ?? '0';
    const ms =
      fracRaw.length === 3
        ? Number.parseInt(fracRaw, 10)
        : fracRaw.length === 2
          ? Number.parseInt(fracRaw, 10) * 10
          : Number.parseInt(fracRaw, 10) * 100;
    const text = (match[4] ?? '').trim();
    lines.push({
      timeMs: min * 60_000 + sec * 1_000 + ms,
      text: text || '· · ·',
    });
  }

  return lines.sort((a, b) => a.timeMs - b.timeMs);
}

function setCachedLyrics(key: string, value: LyricsResponseDto): void {
  if (lyricsCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = lyricsCache.keys().next().value;
    if (oldest) lyricsCache.delete(oldest);
  }
  lyricsCache.set(key, { value, expiresAtMs: Date.now() + LYRICS_CACHE_TTL_MS });
}

async function fetchFromLrcLib(params: {
  track: string;
  artist: string;
  album?: string;
  durationMs?: number;
}): Promise<LyricsResponseDto> {
  const primaryArtist = params.artist.split(',')[0]?.trim() || params.artist;

  const mapRecord = (rec: z.infer<typeof lrcLibRecordSchema>): LyricsResponseDto => {
    const synced = parseSyncedLrc(rec.syncedLyrics);
    const plain = rec.plainLyrics?.trim() || null;
    const instrumental = Boolean(rec.instrumental);
    return {
      found: instrumental || synced.length > 0 || Boolean(plain),
      instrumental,
      trackName: rec.trackName ?? params.track,
      artistName: rec.artistName ?? primaryArtist,
      synced,
      plain,
      source: 'lrclib',
    };
  };

  // 1. Exact lookup via /api/get
  try {
    const getUrl = new URL(LRCLIB_GET_URL);
    getUrl.searchParams.set('track_name', params.track);
    getUrl.searchParams.set('artist_name', primaryArtist);
    if (params.album) getUrl.searchParams.set('album_name', params.album);
    if (params.durationMs && params.durationMs > 0) {
      getUrl.searchParams.set('duration', String(Math.round(params.durationMs / 1000)));
    }

    const res = await fetch(getUrl.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Winskify/1.0 (https://spotify-wjs.vercel.app)',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (res.ok) {
      const parsed = lrcLibRecordSchema.safeParse(await res.json());
      if (parsed.success) {
        const mapped = mapRecord(parsed.data);
        if (mapped.found) return mapped;
      }
    }
  } catch {
    // Fall through to search fallback
  }

  // 2. Fallback search via /api/search (handles remastered/featuring title differences)
  try {
    const cleanTrack = params.track.replace(/\s*[-–(].*$/, '').trim() || params.track;
    const searchUrl = new URL(LRCLIB_SEARCH_URL);
    searchUrl.searchParams.set('track_name', cleanTrack);
    searchUrl.searchParams.set('artist_name', primaryArtist);

    const res = await fetch(searchUrl.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Winskify/1.0 (https://spotify-wjs.vercel.app)',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (res.ok) {
      const parsed = z.array(lrcLibRecordSchema).safeParse(await res.json());
      if (parsed.success && parsed.data.length > 0) {
        const withSynced = parsed.data.find((r) => Boolean(r.syncedLyrics));
        const best = withSynced ?? parsed.data[0];
        if (best) {
          const mapped = mapRecord(best);
          if (mapped.found) return mapped;
        }
      }
    }
  } catch {
    // Return not found cleanly
  }

  return {
    found: false,
    instrumental: false,
    trackName: params.track,
    artistName: primaryArtist,
    synced: [],
    plain: null,
    source: 'none',
  };
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('read', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/lyrics',
    });

    const sp = request.nextUrl.searchParams;
    const raw: Record<string, string> = {};
    sp.forEach((value, key) => {
      raw[key] = value;
    });

    const parsed = querySchema.parse(raw);
    const cacheKey = `${parsed.artist.toLowerCase()}::${parsed.track.toLowerCase()}`;

    if (process.env.NODE_ENV !== 'test') {
      const cached = lyricsCache.get(cacheKey);
      if (cached && cached.expiresAtMs > Date.now()) {
        return jsonNoStore(cached.value);
      }
    }

    const result = await fetchFromLrcLib(parsed);
    if (process.env.NODE_ENV !== 'test') {
      setCachedLyrics(cacheKey, result);
    }

    return jsonNoStore(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}

import 'server-only';
import { z } from 'zod';

const ITUNES_SEARCH_URL = 'https://itunes.apple.com/search';
const REQUEST_TIMEOUT_MS = 2_500;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_CACHE_ENTRIES = 1_000;
const MAX_CONCURRENCY = 6;

const itunesArtistSchema = z.object({
  artistName: z.string().optional(),
  primaryGenreName: z.string().optional(),
});

const itunesResponseSchema = z.object({
  results: z.array(itunesArtistSchema).optional(),
});

interface CachedGenre {
  genres: string[];
  expiresAtMs: number;
}

const genreCache = new Map<string, CachedGenre>();

function normalizeKey(name: string): string {
  return name.trim().toLowerCase();
}

function setCached(key: string, genres: string[]): void {
  if (genreCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = genreCache.keys().next().value;
    if (oldest) genreCache.delete(oldest);
  }
  genreCache.set(key, {
    genres,
    expiresAtMs: Date.now() + CACHE_TTL_MS,
  });
}

async function fetchSingleArtistGenre(artistName: string): Promise<string[]> {
  const key = normalizeKey(artistName);
  if (!key) return [];

  const now = Date.now();
  const cached = genreCache.get(key);
  if (cached && cached.expiresAtMs > now) {
    return cached.genres;
  }

  try {
    const url = new URL(ITUNES_SEARCH_URL);
    url.searchParams.set('term', artistName);
    url.searchParams.set('entity', 'musicArtist');
    url.searchParams.set('limit', '3');

    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      return [];
    }

    const json: unknown = await res.json();
    const parsed = itunesResponseSchema.safeParse(json);
    if (!parsed.success || !parsed.data.results?.length) {
      setCached(key, []);
      return [];
    }

    // Prefer an exact case-insensitive artist name match, else fall back to top result
    const exact = parsed.data.results.find(
      (r) => r.artistName && normalizeKey(r.artistName) === key && r.primaryGenreName
    );
    const chosen = exact ?? parsed.data.results.find((r) => Boolean(r.primaryGenreName));
    const genre = chosen?.primaryGenreName?.trim();
    const genres = genre && genre.toLowerCase() !== 'music' ? [genre] : [];

    setCached(key, genres);
    return genres;
  } catch {
    return [];
  }
}

/**
 * Enriches artist genres via Apple's public iTunes Search catalog (hardcoded origin, SB-4 safe)
 * when Spotify's 2026 Personal-tier API omits `artist.genres`.
 */
export async function enrichArtistGenresViaItunes(
  artistNames: readonly string[]
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (process.env.NODE_ENV === 'test' || artistNames.length === 0) {
    return out;
  }

  const uniqueNames = Array.from(
    new Set(artistNames.map((n) => n.trim()).filter((n) => n.length > 0))
  ).slice(0, 35);

  let cursor = 0;
  const worker = async () => {
    while (cursor < uniqueNames.length) {
      const idx = cursor;
      cursor += 1;
      const name = uniqueNames[idx];
      if (!name) continue;
      const genres = await fetchSingleArtistGenre(name);
      if (genres.length > 0) {
        out.set(normalizeKey(name), genres);
      }
    }
  };

  const workers = Array.from(
    { length: Math.min(MAX_CONCURRENCY, uniqueNames.length) },
    () => worker()
  );
  await Promise.all(workers);

  return out;
}

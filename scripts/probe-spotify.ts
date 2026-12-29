/**
 * Dev-only Spotify Web API capability probe (Phase 0 / Phase 1).
 * Calls one representative read endpoint per capability, prints a status table,
 * and upserts results into `endpoint_capabilities`.
 *
 * Usage:
 *   SPOTIFY_DEV_ACCESS_TOKEN=... tsx scripts/probe-spotify.ts
 *   or: tsx scripts/probe-spotify.ts --user-id <app_users.id>
 */
import { createClient } from '@supabase/supabase-js';
import type { CapabilityName, CapabilityStatus } from '../lib/types/spotify-dto';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run scripts/probe-spotify.ts in production.');
  process.exit(1);
}

interface ProbeSpec {
  capability: CapabilityName;
  method: 'GET';
  path: string;
}

const SAMPLE_ARTIST_ID = '0OdUWJ0sBjDrqHygGUXeCF'; // Band of Horses (public catalog ID)
const SAMPLE_TRACK_ID = '4cOdK2wGLETKBW3PvgPWqT';

const PROBES: ProbeSpec[] = [
  { capability: 'topItems', method: 'GET', path: '/me/top/tracks?limit=1' },
  { capability: 'recentlyPlayed', method: 'GET', path: '/me/player/recently-played?limit=1' },
  { capability: 'queue', method: 'GET', path: '/me/player/queue' },
  { capability: 'libraryUnified', method: 'GET', path: `/me/library/contains?uris=spotify:track:${SAMPLE_TRACK_ID}` },
  { capability: 'libraryLegacy', method: 'GET', path: `/me/tracks/contains?ids=${SAMPLE_TRACK_ID}` },
  { capability: 'followArtists', method: 'GET', path: '/me/following?type=artist&limit=1' },
  { capability: 'episodes', method: 'GET', path: '/me/episodes?limit=1' },
  { capability: 'audiobooks', method: 'GET', path: '/me/audiobooks?limit=1' },
  { capability: 'search', method: 'GET', path: '/search?q=synth&type=track&limit=1' },
  { capability: 'artistTopTracks', method: 'GET', path: `/artists/${SAMPLE_ARTIST_ID}/top-tracks` },
];

async function resolveAccessToken(): Promise<string> {
  if (process.env.SPOTIFY_DEV_ACCESS_TOKEN) {
    return process.env.SPOTIFY_DEV_ACCESS_TOKEN;
  }
  console.error(
    'Set SPOTIFY_DEV_ACCESS_TOKEN in your local shell (never commit it) before running probe-spotify.ts.'
  );
  process.exit(1);
}

async function run(): Promise<void> {
  const accessToken = await resolveAccessToken();
  const results: Array<{ capability: CapabilityName; status: CapabilityStatus; http: number }> = [];

  for (const probe of PROBES) {
    const res = await fetch(`https://api.spotify.com/v1${probe.path}`, {
      method: probe.method,
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8_000),
    });

    const status: CapabilityStatus =
      res.status >= 200 && res.status < 300
        ? 'available'
        : res.status === 403
          ? 'forbidden'
          : 'unknown';

    results.push({ capability: probe.capability, status, http: res.status });
  }

  console.table(results);

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (supabaseUrl && serviceKey) {
    const db = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const now = new Date().toISOString();
    for (const r of results) {
      const { error } = await db.from('endpoint_capabilities').upsert(
        {
          capability: r.capability,
          status: r.status,
          last_http_status: r.http,
          checked_at: now,
        },
        { onConflict: 'capability' }
      );
      if (error) {
        console.error(`Failed to upsert ${r.capability}: ${error.message}`);
      }
    }
    console.info('Upserted capability results into endpoint_capabilities.');
  } else {
    console.info('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set; skipped DB upsert.');
  }
}

run().catch((err) => {
  console.error('Probe failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});

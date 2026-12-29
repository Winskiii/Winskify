import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { enrichArtistGenresViaItunes } from '@/lib/enrichment/genres';
import { getSavedTracks } from '@/lib/spotify/endpoints/library';
import {
  executePlayerAction,
  getPlaybackState,
} from '@/lib/spotify/endpoints/player';
import { getPlaylistDetail } from '@/lib/spotify/endpoints/playlists';
import { searchCatalog } from '@/lib/spotify/endpoints/search';
import { getTopTracks } from '@/lib/spotify/endpoints/top';
import {
  enforceRateLimit,
  jsonNoStore,
  requireMutatingUser,
  SpotifyApiError,
  toErrorResponse,
} from '@/lib/spotify/errors';
import { spotifyIdSchema } from '@/lib/spotify/ids';
import {
  buildSmartShuffleOrder,
  type SmartShuffleTrackInput,
} from '@/lib/spotify/smart-shuffle';
import type { TrackDto } from '@/lib/types/spotify-dto';

export const dynamic = 'force-dynamic';

const smartShuffleBodySchema = z
  .object({
    playlistId: spotifyIdSchema.optional(),
    deviceId: z.string().trim().min(1).max(128).optional(),
    mode: z.enum(['balanced', 'discovery', 'familiar']).default('balanced'),
  })
  .strict();

function toSmartInput(track: TrackDto): SmartShuffleTrackInput | null {
  if (!track || track.isLocal || !track.uri.startsWith('spotify:track:')) return null;
  const primary = track.artists[0];
  return {
    id: track.id,
    uri: track.uri,
    name: track.name,
    primaryArtistKey: (primary?.id || primary?.name || track.uri).trim().toLowerCase(),
    primaryArtistName: primary?.name?.trim() || 'Unknown Artist',
  };
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireMutatingUser(request, '/api/player/smart-shuffle');
    await enforceRateLimit('player:action', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/player/smart-shuffle',
    });

    const rawBody: unknown = await request.json().catch(() => ({}));
    const body = smartShuffleBodySchema.parse(rawBody);

    // 1. Gather core tracks (either from a specific playlist or from user's top + saved library)
    const coreTracks: SmartShuffleTrackInput[] = [];
    let avoidFirstUri: string | null = null;

    if (body.playlistId) {
      const playlist = await getPlaylistDetail(ctx.userId, body.playlistId, {
        offset: 0,
        limit: 50,
      });
      for (const entry of playlist.items.items) {
        if (!entry.track || entry.isLocal) continue;
        const mapped = toSmartInput(entry.track);
        if (mapped) coreTracks.push(mapped);
      }
    } else {
      const [playbackRes, topRes, savedRes] = await Promise.allSettled([
        getPlaybackState(ctx.userId),
        getTopTracks(ctx.userId, { range: 'short_term', limit: 30, offset: 0, includeDeltas: false }),
        getSavedTracks(ctx.userId, { limit: 20, offset: 0 }),
      ]);

      if (playbackRes.status === 'fulfilled' && playbackRes.value?.item) {
        avoidFirstUri = playbackRes.value.item.uri;
      }
      if (topRes.status === 'fulfilled') {
        for (const t of topRes.value.items) {
          const mapped = toSmartInput(t);
          if (mapped) coreTracks.push(mapped);
        }
      }
      if (savedRes.status === 'fulfilled') {
        for (const t of savedRes.value.items) {
          const mapped = toSmartInput(t);
          if (mapped) coreTracks.push(mapped);
        }
      }
    }

    if (coreTracks.length === 0) {
      throw new SpotifyApiError(
        'validation',
        400,
        'no playable spotify tracks found to build a smart shuffle queue.'
      );
    }

    // 2. Discover fresh matching tracks via Spotify Search (works on 2026 Personal tier!)
    const artistFreq = new Map<string, { name: string; count: number }>();
    for (const t of coreTracks) {
      if (!t.primaryArtistName || t.primaryArtistName === 'Unknown Artist') continue;
      const existing = artistFreq.get(t.primaryArtistKey);
      if (existing) {
        existing.count += 1;
      } else {
        artistFreq.set(t.primaryArtistKey, { name: t.primaryArtistName, count: 1 });
      }
    }

    const topSeedArtists = Array.from(artistFreq.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
      .map((a) => a.name);

    // Enrich top seed artists with genres (7-day cached) to build genre discovery queries
    const genreMap = await enrichArtistGenresViaItunes(topSeedArtists).catch(
      () => new Map<string, string[]>()
    );
    const seedGenres = Array.from(
      new Set(
        Array.from(genreMap.values())
          .flat()
          .map((g) => g.trim())
          .filter((g) => g.length > 0 && g.toLowerCase() !== 'music')
      )
    ).slice(0, 2);

    const discoveryQueries: string[] = [];
    for (const genre of seedGenres) {
      discoveryQueries.push(`genre:"${genre.slice(0, 40)}"`);
    }
    for (const artistName of topSeedArtists.slice(0, 2)) {
      discoveryQueries.push(`artist:"${artistName.slice(0, 50)}"`);
    }

    const discoverySearches = await Promise.allSettled(
      discoveryQueries.slice(0, 3).map((q) =>
        searchCatalog(ctx.userId, {
          query: q,
          types: ['track'],
          limit: 10,
        })
      )
    );

    const discoveryPool: SmartShuffleTrackInput[] = [];
    for (const settled of discoverySearches) {
      if (settled.status !== 'fulfilled') continue;
      for (const t of settled.value.tracks) {
        const mapped = toSmartInput(t);
        if (mapped) discoveryPool.push(mapped);
      }
    }

    // 3. Run Winskify's anti-clumping + discovery interleaving Smart Shuffle algorithm
    const result = buildSmartShuffleOrder(coreTracks, discoveryPool, {
      mode: body.mode,
      maxTracks: 45,
      avoidFirstUri,
    });

    const uris = result.items.map((item) => item.uri);
    if (uris.length === 0) {
      throw new SpotifyApiError('validation', 400, 'could not assemble smart shuffle tracks.');
    }

    // 4. Start playback with our exact smart-shuffled order (disable Spotify's naive shuffle)
    await executePlayerAction(ctx.userId, {
      action: 'play',
      deviceId: body.deviceId,
      uris,
    });
    await executePlayerAction(ctx.userId, {
      action: 'shuffle',
      state: false,
      deviceId: body.deviceId,
    }).catch(() => {});

    return jsonNoStore({
      ok: true,
      mode: body.mode,
      totalTracks: result.items.length,
      coreCount: result.coreCount,
      discoveryCount: result.discoveryCount,
      uniqueArtists: result.uniqueArtists,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

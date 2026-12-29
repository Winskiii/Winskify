import { http, HttpResponse } from 'msw';
import {
  VALID_PLAYLIST_COLLAB_ID,
  VALID_PLAYLIST_OTHER_ID,
  VALID_PLAYLIST_OWNED_ID,
  rawArtistFixture,
  rawCollaborativePlaylistFixture,
  rawOtherOwnedPlaylistFixture,
  rawPlaybackStateFixture,
  rawPrivatePlaylistFixture,
  rawPublicPlaylistFixture,
  rawTrackFixture,
} from '@/tests/mocks/spotify/fixtures';

const BASE = 'https://api.spotify.com/v1';

export const defaultSpotifyHandlers = [
  http.get(`${BASE}/me/player`, () => HttpResponse.json(rawPlaybackStateFixture)),

  http.get(`${BASE}/me/player/recently-played`, () =>
    HttpResponse.json({
      items: [
        {
          played_at: '2026-12-29T01:00:00.000Z',
          track: rawTrackFixture,
          context: {
            type: 'playlist',
            uri: `spotify:playlist:${rawPrivatePlaylistFixture.id}`,
          },
        },
      ],
      cursors: { before: '1735430000000' },
      limit: 20,
    })
  ),

  http.get(`${BASE}/me/top/tracks`, () =>
    HttpResponse.json({
      items: [rawTrackFixture],
      total: 1,
      limit: 20,
      offset: 0,
      next: null,
    })
  ),

  http.get(`${BASE}/me/top/artists`, () =>
    HttpResponse.json({
      items: [rawArtistFixture],
      total: 1,
      limit: 20,
      offset: 0,
      next: null,
    })
  ),

  http.get(`${BASE}/me/playlists`, () =>
    HttpResponse.json({
      items: [
        rawPublicPlaylistFixture,
        rawPrivatePlaylistFixture,
        rawCollaborativePlaylistFixture,
      ],
      total: 3,
      limit: 50,
      offset: 0,
      next: null,
    })
  ),

  http.get(`${BASE}/playlists/${VALID_PLAYLIST_OWNED_ID}`, () =>
    HttpResponse.json(rawPublicPlaylistFixture)
  ),

  http.get(`${BASE}/playlists/${VALID_PLAYLIST_OTHER_ID}`, () =>
    HttpResponse.json(rawOtherOwnedPlaylistFixture)
  ),

  http.get(`${BASE}/playlists/${VALID_PLAYLIST_COLLAB_ID}`, () =>
    HttpResponse.json(rawCollaborativePlaylistFixture)
  ),

  http.put(`${BASE}/playlists/:id`, () => new HttpResponse(null, { status: 204 })),

  http.post(`${BASE}/playlists/:id/items`, () =>
    HttpResponse.json({ snapshot_id: 'snap-updated-1' }, { status: 201 })
  ),
];

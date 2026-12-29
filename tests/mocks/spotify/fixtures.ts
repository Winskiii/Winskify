export const VALID_TRACK_ID = '4cOdK2wGLETKBW3PvgPWqT';
export const VALID_ARTIST_ID = '0gxyHStUsqpMadRV0Di1Qt';
export const VALID_ALBUM_ID = '6tG8sCK4htJOLjlWwb7gZB';
export const VALID_PLAYLIST_OWNED_ID = '37i9dQZF1DXcBWIGoYBM5M';
export const VALID_PLAYLIST_OTHER_ID = '37i9dQZF1DX0XUsuxWHRQd';
export const VALID_PLAYLIST_PRIVATE_ID = '1111111111111111111111';
export const VALID_PLAYLIST_COLLAB_ID = '2222222222222222222222';
export const VALID_USER_UUID = '11111111-1111-1111-1111-111111111111';
export const OWNER_SPOTIFY_ID = 'winston-owner';
export const OTHER_SPOTIFY_ID = 'someone-else';

export const rawTrackFixture = {
  id: VALID_TRACK_ID,
  name: 'Never Gonna Give You Up',
  uri: `spotify:track:${VALID_TRACK_ID}`,
  type: 'track' as const,
  external_urls: { spotify: `https://open.spotify.com/track/${VALID_TRACK_ID}` },
  duration_ms: 213573,
  explicit: false,
  track_number: 1,
  disc_number: 1,
  is_playable: true,
  popularity: 80,
  artists: [
    {
      id: VALID_ARTIST_ID,
      name: 'Rick Astley',
      uri: `spotify:artist:${VALID_ARTIST_ID}`,
      external_urls: { spotify: `https://open.spotify.com/artist/${VALID_ARTIST_ID}` },
    },
  ],
  album: {
    id: VALID_ALBUM_ID,
    name: 'Whenever You Need Somebody',
    uri: `spotify:album:${VALID_ALBUM_ID}`,
    external_urls: { spotify: `https://open.spotify.com/album/${VALID_ALBUM_ID}` },
    images: [{ url: 'https://i.scdn.co/image/ab67616d0000b2731234', width: 640, height: 640 }],
    release_date: '1987-11-16',
  },
};

export const rawArtistFixture = {
  id: VALID_ARTIST_ID,
  name: 'Rick Astley',
  uri: `spotify:artist:${VALID_ARTIST_ID}`,
  external_urls: { spotify: `https://open.spotify.com/artist/${VALID_ARTIST_ID}` },
  images: [{ url: 'https://i.scdn.co/image/ab6761610000e5eb1234', width: 640, height: 640 }],
  genres: ['pop', 'synth-pop'],
  followers: { total: 4200000 },
  popularity: 77,
};

export const rawPublicPlaylistFixture = {
  id: VALID_PLAYLIST_OWNED_ID,
  name: 'Public Studio Mix',
  description: 'Rock &amp; Roll &mdash; <a href="spotify:artist:123">Live</a> &quot;Session&quot;',
  uri: `spotify:playlist:${VALID_PLAYLIST_OWNED_ID}`,
  external_urls: { spotify: `https://open.spotify.com/playlist/${VALID_PLAYLIST_OWNED_ID}` },
  images: [{ url: 'https://i.scdn.co/image/public-cover', width: 640, height: 640 }],
  owner: {
    id: OWNER_SPOTIFY_ID,
    display_name: 'Winston',
    external_urls: { spotify: `https://open.spotify.com/user/${OWNER_SPOTIFY_ID}` },
  },
  public: true,
  collaborative: false,
  snapshot_id: 'snap-public-1',
  tracks: { total: 12 },
};

export const rawPrivatePlaylistFixture = {
  id: VALID_PLAYLIST_PRIVATE_ID,
  name: 'SECRET PRIVATE DIARY PLAYLIST',
  description: 'Do not leak this private description',
  uri: `spotify:playlist:${VALID_PLAYLIST_PRIVATE_ID}`,
  external_urls: { spotify: `https://open.spotify.com/playlist/${VALID_PLAYLIST_PRIVATE_ID}` },
  images: [],
  owner: {
    id: OWNER_SPOTIFY_ID,
    display_name: 'Winston',
    external_urls: { spotify: `https://open.spotify.com/user/${OWNER_SPOTIFY_ID}` },
  },
  public: false,
  collaborative: false,
  snapshot_id: 'snap-private-1',
  tracks: { total: 3 },
};

export const rawCollaborativePlaylistFixture = {
  id: VALID_PLAYLIST_COLLAB_ID,
  name: 'SECRET COLLAB PLAYLIST',
  description: 'Collaborative mix with friends',
  uri: `spotify:playlist:${VALID_PLAYLIST_COLLAB_ID}`,
  external_urls: { spotify: `https://open.spotify.com/playlist/${VALID_PLAYLIST_COLLAB_ID}` },
  images: [],
  owner: {
    id: OTHER_SPOTIFY_ID,
    display_name: 'Friend',
    external_urls: { spotify: `https://open.spotify.com/user/${OTHER_SPOTIFY_ID}` },
  },
  public: true,
  collaborative: true,
  snapshot_id: 'snap-collab-1',
  tracks: { total: 5 },
};

export const rawOtherOwnedPlaylistFixture = {
  id: VALID_PLAYLIST_OTHER_ID,
  name: 'Someone Elses Playlist',
  description: 'Not editable by Winston',
  uri: `spotify:playlist:${VALID_PLAYLIST_OTHER_ID}`,
  external_urls: { spotify: `https://open.spotify.com/playlist/${VALID_PLAYLIST_OTHER_ID}` },
  images: [],
  owner: {
    id: OTHER_SPOTIFY_ID,
    display_name: 'Other Person',
    external_urls: { spotify: `https://open.spotify.com/user/${OTHER_SPOTIFY_ID}` },
  },
  public: true,
  collaborative: false,
  snapshot_id: 'snap-other-1',
  tracks: { total: 20 },
};

export const rawPlaybackStateFixture = {
  is_playing: true,
  timestamp: 1735430400000,
  progress_ms: 42000,
  shuffle_state: false,
  repeat_state: 'off' as const,
  currently_playing_type: 'track' as const,
  device: {
    id: 'device-macbook-123',
    name: 'Winston Personal MacBook Pro',
    type: 'Computer',
    is_active: true,
    is_restricted: false,
    is_private_session: false,
    volume_percent: 65,
    supports_volume: true,
  },
  context: {
    type: 'playlist',
    uri: `spotify:playlist:${VALID_PLAYLIST_PRIVATE_ID}`,
    external_urls: { spotify: `https://open.spotify.com/playlist/${VALID_PLAYLIST_PRIVATE_ID}` },
  },
  item: rawTrackFixture,
  actions: { disallows: {} },
};

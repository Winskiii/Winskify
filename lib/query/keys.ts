import type { TimeRange } from '@/lib/types/spotify-dto';

export const queryKeys = {
  player: {
    all: ['player'] as const,
    state: () => ['player', 'state'] as const,
    devices: () => ['player', 'devices'] as const,
    queue: () => ['player', 'queue'] as const,
  },
  library: {
    all: ['library'] as const,
    contains: (uri: string) => ['library', 'contains', uri] as const,
  },
  playlists: {
    all: ['playlists'] as const,
    list: () => ['playlists', 'list'] as const,
    detail: (id: string) => ['playlists', 'detail', id] as const,
  },
  share: {
    nowPlaying: (token: string) => ['share', token, 'now-playing'] as const,
    top: (token: string, type: 'tracks' | 'artists', range: TimeRange) =>
      ['share', token, 'top', type, range] as const,
  },
};

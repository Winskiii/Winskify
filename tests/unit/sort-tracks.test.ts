import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TRACK_SORT,
  filterTrackItems,
  findDuplicateIndices,
  sortTrackItems,
  toggleTrackSort,
} from '@/lib/query/sort-tracks';

interface MockRow {
  id: string;
  title: string;
  album: string;
  addedAt: string | null;
  durationMs: number;
}

const ROWS: MockRow[] = [
  { id: '1', title: 'Wonderwall', album: 'Morning Glory', addedAt: '2026-01-06T10:00:00Z', durationMs: 258_000 },
  { id: '2', title: 'All I Want', album: 'In A Perfect World', addedAt: '2026-03-12T10:00:00Z', durationMs: 305_000 },
  { id: '3', title: 'Mercy', album: 'Illuminate', addedAt: '2025-11-20T10:00:00Z', durationMs: 208_000 },
];

const extract = (r: MockRow) => ({
  title: r.title,
  album: r.album,
  timestampIso: r.addedAt,
  durationMs: r.durationMs,
});

describe('lib/query/sort-tracks', () => {
  it('cycles added and duration as desc -> asc -> default, and title/album as asc -> desc -> default', () => {
    const a1 = toggleTrackSort(DEFAULT_TRACK_SORT, 'added');
    expect(a1).toEqual({ field: 'added', direction: 'desc' });
    const a2 = toggleTrackSort(a1, 'added');
    expect(a2).toEqual({ field: 'added', direction: 'asc' });
    const a3 = toggleTrackSort(a2, 'added');
    expect(a3).toEqual(DEFAULT_TRACK_SORT);

    const t1 = toggleTrackSort(DEFAULT_TRACK_SORT, 'title');
    expect(t1).toEqual({ field: 'title', direction: 'asc' });
    const t2 = toggleTrackSort(t1, 'title');
    expect(t2).toEqual({ field: 'title', direction: 'desc' });
    const t3 = toggleTrackSort(t2, 'title');
    expect(t3).toEqual(DEFAULT_TRACK_SORT);
  });

  it('sorts by newest/oldest added, duration, title, and album accurately', () => {
    const newestFirst = sortTrackItems(ROWS, { field: 'added', direction: 'desc' }, extract);
    expect(newestFirst.map((r) => r.id)).toEqual(['2', '1', '3']);

    const oldestFirst = sortTrackItems(ROWS, { field: 'added', direction: 'asc' }, extract);
    expect(oldestFirst.map((r) => r.id)).toEqual(['3', '1', '2']);

    const longestFirst = sortTrackItems(ROWS, { field: 'duration', direction: 'desc' }, extract);
    expect(longestFirst.map((r) => r.id)).toEqual(['2', '1', '3']);

    const shortestFirst = sortTrackItems(ROWS, { field: 'duration', direction: 'asc' }, extract);
    expect(shortestFirst.map((r) => r.id)).toEqual(['3', '1', '2']);

    const titleAsc = sortTrackItems(ROWS, { field: 'title', direction: 'asc' }, extract);
    expect(titleAsc.map((r) => r.id)).toEqual(['2', '3', '1']);

    const albumDesc = sortTrackItems(ROWS, { field: 'album', direction: 'desc' }, extract);
    expect(albumDesc.map((r) => r.id)).toEqual(['1', '2', '3']);
  });

  it('filters track items across title, artist, and album case-insensitively', () => {
    const filtered = filterTrackItems(ROWS, 'morn', (r) => ({
      title: r.title,
      artists: 'Oasis',
      album: r.album,
    }));
    expect(filtered.map((r) => r.id)).toEqual(['1']);
  });

  it('detects duplicate playlist tracks while keeping the first occurrence and skipping local files', () => {
    const playlist = [
      { uri: 'spotify:track:aaa', title: 'Wonderwall', artist: 'Oasis', isLocal: false },
      { uri: 'spotify:track:bbb', title: 'Mercy', artist: 'Shawn Mendes', isLocal: false },
      { uri: 'spotify:track:aaa', title: 'Wonderwall', artist: 'Oasis', isLocal: false },
      { uri: 'spotify:track:ccc', title: 'mercy', artist: 'shawn mendes', isLocal: false },
      { uri: 'spotify:local:::local:120', title: 'Wonderwall', artist: 'Oasis', isLocal: true },
    ];

    const dupes = findDuplicateIndices(playlist, (p) => ({
      uri: p.uri,
      title: p.title,
      primaryArtist: p.artist,
      isLocal: p.isLocal,
    }));
    expect(dupes).toEqual([2, 3]);
  });
});

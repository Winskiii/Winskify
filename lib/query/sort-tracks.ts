// Pure, deterministic client-side tracklist sorting utility (Spotify-style column filters).

export type TrackSortField = 'default' | 'title' | 'album' | 'added' | 'duration';
export type SortDirection = 'asc' | 'desc';

export interface TrackSortState {
  field: TrackSortField;
  direction: SortDirection;
}

export const DEFAULT_TRACK_SORT: TrackSortState = {
  field: 'default',
  direction: 'asc',
};

/**
 * Cycles column sort state on header click:
 * - `title` / `album`: asc (A-Z) -> desc (Z-A) -> default
 * - `added` / `duration`: desc (Newest / Longest) -> asc (Oldest / Shortest) -> default
 */
export function toggleTrackSort(
  current: TrackSortState,
  field: Exclude<TrackSortField, 'default'>
): TrackSortState {
  const defaultDir: SortDirection = field === 'added' || field === 'duration' ? 'desc' : 'asc';
  const flippedDir: SortDirection = defaultDir === 'desc' ? 'asc' : 'desc';

  if (current.field !== field) {
    return { field, direction: defaultDir };
  }
  if (current.direction === defaultDir) {
    return { field, direction: flippedDir };
  }
  return DEFAULT_TRACK_SORT;
}

export interface SortableTrackFields {
  title: string;
  album: string;
  timestampIso?: string | null;
  durationMs: number;
}

/**
 * Returns a new stably sorted array without mutating `items`.
 */
export function sortTrackItems<T>(
  items: readonly T[],
  sort: TrackSortState,
  extract: (item: T) => SortableTrackFields
): T[] {
  if (sort.field === 'default' || items.length <= 1) {
    return [...items];
  }

  const dir = sort.direction === 'asc' ? 1 : -1;
  const indexed = items.map((item, originalIndex) => ({
    item,
    originalIndex,
    fields: extract(item),
  }));

  indexed.sort((a, b) => {
    let cmp = 0;

    if (sort.field === 'title') {
      cmp = a.fields.title.localeCompare(b.fields.title, undefined, {
        sensitivity: 'base',
        numeric: true,
      });
    } else if (sort.field === 'album') {
      cmp = a.fields.album.localeCompare(b.fields.album, undefined, {
        sensitivity: 'base',
        numeric: true,
      });
    } else if (sort.field === 'duration') {
      cmp = (a.fields.durationMs || 0) - (b.fields.durationMs || 0);
    } else if (sort.field === 'added') {
      const tsA = a.fields.timestampIso ? Date.parse(a.fields.timestampIso) : Number.NaN;
      const tsB = b.fields.timestampIso ? Date.parse(b.fields.timestampIso) : Number.NaN;
      const validA = !Number.isNaN(tsA);
      const validB = !Number.isNaN(tsB);
      if (validA && validB) {
        cmp = tsA - tsB;
      } else if (validA) {
        return -1; // Always keep valid dates ahead of missing dates
      } else if (validB) {
        return 1;
      } else {
        cmp = 0;
      }
    }

    if (cmp !== 0) return cmp * dir;
    return a.originalIndex - b.originalIndex;
  });

  return indexed.map((entry) => entry.item);
}

export interface FilterableTrackFields {
  title: string;
  artists: string;
  album: string;
}

/**
 * Case-insensitive substring filter across track title, artist names, and album name.
 */
export function filterTrackItems<T>(
  items: readonly T[],
  rawQuery: string,
  extract: (item: T) => FilterableTrackFields
): T[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [...items];
  return items.filter((item) => {
    const f = extract(item);
    return (
      f.title.toLowerCase().includes(q) ||
      f.artists.toLowerCase().includes(q) ||
      f.album.toLowerCase().includes(q)
    );
  });
}

export interface DuplicateTrackCandidate {
  uri: string;
  title: string;
  primaryArtist: string;
  isLocal?: boolean;
}

/**
 * Finds duplicate occurrences in a playlist while always keeping the FIRST occurrence.
 * Matches by identical URI or identical normalized (title + primaryArtist).
 * Skips local files since Spotify's DELETE playlist items API cannot remove local URIs.
 */
export function findDuplicateIndices<T>(
  items: readonly T[],
  extract: (item: T) => DuplicateTrackCandidate
): number[] {
  const seenUris = new Set<string>();
  const seenKeys = new Set<string>();
  const duplicateIndices: number[] = [];

  items.forEach((item, idx) => {
    const info = extract(item);
    const normTitle = info.title.trim().toLowerCase();
    const normArtist = info.primaryArtist.trim().toLowerCase();
    const nameKey = normTitle && normArtist ? `${normTitle}::${normArtist}` : '';

    const isDup =
      (Boolean(info.uri) && seenUris.has(info.uri)) ||
      (Boolean(nameKey) && seenKeys.has(nameKey));

    if (isDup) {
      if (!info.isLocal && info.uri.startsWith('spotify:track:')) {
        duplicateIndices.push(idx);
      }
      return;
    }

    if (info.uri) seenUris.add(info.uri);
    if (nameKey) seenKeys.add(nameKey);
  });

  return duplicateIndices;
}

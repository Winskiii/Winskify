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

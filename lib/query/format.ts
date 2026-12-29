import type {
  ArtistSummaryDto,
  EpisodeDto,
  SpotifyImage,
  TimeRange,
  TrackDto,
} from '@/lib/types/spotify-dto';

/**
 * Client-safe validation that an external URL is strictly a Spotify open URL.
 */
export function isSafeSpotifyUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'open.spotify.com';
  } catch {
    return false;
  }
}

/**
 * Formats milliseconds as m:ss or h:mm:ss (tabular numerals).
 */
export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) {
    return '0:00';
  }
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const paddedSeconds = String(seconds).padStart(2, '0');

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${paddedSeconds}`;
  }
  return `${minutes}:${paddedSeconds}`;
}

/**
 * Formats milliseconds into accessible spoken duration, e.g. "1 minute 12 seconds".
 */
export function formatDurationSpoken(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms <= 0) {
    return '0 seconds';
  }
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts: string[] = [];

  if (hours > 0) {
    parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`);
  }
  if (minutes > 0) {
    parts.push(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`);
  }
  if (seconds > 0 || parts.length === 0) {
    parts.push(`${seconds} ${seconds === 1 ? 'second' : 'seconds'}`);
  }
  return parts.join(' ');
}

/**
 * Formats total playlist duration as "2 h 31 min" or "42 min".
 */
export function formatTotalDuration(totalMs: number): string {
  if (!Number.isFinite(totalMs) || totalMs <= 0) return '0 min';
  const totalMinutes = Math.round(totalMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
  }
  return `${Math.max(1, minutes)} min`;
}

/**
 * Formats an ISO timestamp into a concise lowercase relative time ("just now", "4m ago", "2h ago", "3d ago", or "mar 12").
 */
export function formatRelativeTime(isoString: string | null | undefined, nowMs = Date.now()): string {
  if (!isoString) return '';
  const time = Date.parse(isoString);
  if (Number.isNaN(time)) return '';

  const diffSeconds = Math.max(0, Math.floor((nowMs - time) / 1000));
  if (diffSeconds < 60) return 'just now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;

  const date = new Date(time);
  return date
    .toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    .toLowerCase();
}

/**
 * Formats an ISO timestamp into a day divider label ("TODAY", "YESTERDAY", or "MAR 12, 2026").
 */
export function formatDayHeading(isoString: string, nowMs = Date.now()): string {
  const time = Date.parse(isoString);
  if (Number.isNaN(time)) return 'UNKNOWN DATE';

  const target = new Date(time);
  const now = new Date(nowMs);

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfTarget) / 86_400_000);

  if (diffDays === 0) return 'TODAY';
  if (diffDays === 1) return 'YESTERDAY';
  return target
    .toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: target.getFullYear() === now.getFullYear() ? undefined : 'numeric',
    })
    .toUpperCase();
}

/**
 * Formats 1-based rank as zero-padded two-digit string ("01", "02", ...).
 */
export function formatRank(rank: number): string {
  return String(rank).padStart(2, '0');
}

/**
 * Picks the best Spotify image URL for a desired rendered pixel size.
 */
export function getBestImageUrl(
  images: readonly SpotifyImage[] | null | undefined,
  preferredWidth = 300
): string | null {
  if (!images || images.length === 0) return null;
  const withDims = images.filter(
    (img): img is SpotifyImage & { width: number } =>
      typeof img.width === 'number' && img.width > 0
  );
  if (withDims.length === 0) {
    return images[0]?.url ?? null;
  }

  // Prefer the smallest image >= preferredWidth, otherwise the largest available.
  const sortedAsc = [...withDims].sort((a, b) => a.width - b.width);
  const match = sortedAsc.find((img) => img.width >= preferredWidth);
  return (match ?? sortedAsc[sortedAsc.length - 1])?.url ?? null;
}

export function getArtistNames(artists: readonly ArtistSummaryDto[] | null | undefined): string {
  if (!artists || artists.length === 0) return '';
  return artists.map((a) => a.name).join(', ');
}

export function isTrackDto(item: TrackDto | EpisodeDto | null | undefined): item is TrackDto {
  return Boolean(item && 'album' in item && 'artists' in item);
}

export function isEpisodeDto(item: TrackDto | EpisodeDto | null | undefined): item is EpisodeDto {
  return Boolean(item && !('album' in item));
}

export function getItemArtwork(
  item: TrackDto | EpisodeDto | null | undefined,
  preferredWidth = 300
): string | null {
  if (!item) return null;
  if (isTrackDto(item)) {
    return getBestImageUrl(item.album.images, preferredWidth);
  }
  return getBestImageUrl(item.images.length > 0 ? item.images : item.show?.images, preferredWidth);
}

export function getItemSecondaryText(item: TrackDto | EpisodeDto | null | undefined): string {
  if (!item) return '';
  if (isTrackDto(item)) {
    return getArtistNames(item.artists);
  }
  return item.show?.name ?? item.show?.publisher ?? '';
}

export function timeRangeLabel(range: TimeRange): string {
  switch (range) {
    case 'short_term':
      return '4 weeks';
    case 'medium_term':
      return '6 months';
    case 'long_term':
      return '1 year';
  }
}

export const TIME_RANGE_OPTIONS: ReadonlyArray<{ value: TimeRange; label: string }> = [
  { value: 'short_term', label: '4 weeks' },
  { value: 'medium_term', label: '6 months' },
  { value: 'long_term', label: '1 year' },
];

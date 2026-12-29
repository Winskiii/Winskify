// Shared client-safe DTO contracts for Winskify.
// NEVER import 'server-only' here — shared across API routes, Server Components, and Client Components.

export type TimeRange = 'short_term' | 'medium_term' | 'long_term';

export type CapabilityName =
  | 'artistTopTracks'
  | 'libraryUnified'
  | 'libraryLegacy'
  | 'followArtists'
  | 'followPlaylists'
  | 'playlistCover'
  | 'audiobooks'
  | 'episodes'
  | 'queue'
  | 'recentlyPlayed'
  | 'topItems'
  | 'search'
  | 'webPlayback';

export type CapabilityStatus = 'available' | 'forbidden' | 'unknown';

export type CapabilityMap = Record<CapabilityName, CapabilityStatus>;

export type ApiErrorCode =
  | 'unauthenticated'
  | 'reauth_required'
  | 'forbidden_tier'
  | 'premium_required'
  | 'no_active_device'
  | 'rate_limited'
  | 'validation'
  | 'upstream'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'payload_too_large';

export interface ApiErrorResponse {
  error: ApiErrorCode;
  message?: string;
  retryAfterSeconds?: number;
  details?: Record<string, string[]>;
}

export interface PaginatedResponse<T> {
  items: T[];
  total?: number;
  limit: number;
  offset?: number;
  nextCursor?: string | null;
  hasMore: boolean;
}

export interface SpotifyImage {
  url: string;
  width: number | null;
  height: number | null;
}

export interface ArtistSummaryDto {
  id: string;
  name: string;
  uri: string;
  spotifyUrl: string;
}

export interface ArtistDto extends ArtistSummaryDto {
  images: SpotifyImage[];
  genres: string[];
  followersTotal?: number;
  popularity?: number;
  /** Factual count of user's Top 50 tracks by this artist in the active time range */
  topTracksCount?: number;
  /** Factual summed durationMs of those top tracks */
  topTracksDurationMs?: number;
  /** Factual logged plays for this artist within the active time range */
  loggedPlayCount?: number;
  /** Factual summed listening durationMs from logged plays for this artist */
  loggedDurationMs?: number;
}

export interface AlbumSummaryDto {
  id: string;
  name: string;
  uri: string;
  spotifyUrl: string;
  albumType: string;
  releaseDate: string;
  totalTracks: number;
  images: SpotifyImage[];
  artists: ArtistSummaryDto[];
}

export interface TrackAlbumSummaryDto {
  id: string;
  name: string;
  uri: string;
  spotifyUrl: string;
  images: SpotifyImage[];
  releaseDate?: string;
}

export interface TrackDto {
  id: string;
  name: string;
  uri: string;
  spotifyUrl: string;
  durationMs: number;
  explicit: boolean;
  trackNumber?: number;
  discNumber?: number;
  isPlayable?: boolean;
  isLocal?: boolean;
  artists: ArtistSummaryDto[];
  album: TrackAlbumSummaryDto;
  popularity?: number;
}

export interface AlbumDto extends AlbumSummaryDto {
  label?: string;
  copyrights?: string[];
  tracks?: PaginatedResponse<TrackDto>;
}

export interface ResumePointDto {
  fullyPlayed: boolean;
  resumePositionMs: number;
}

export interface ShowSummaryDto {
  id: string;
  name: string;
  publisher: string;
  uri: string;
  spotifyUrl: string;
  images: SpotifyImage[];
}

export interface EpisodeDto {
  id: string;
  name: string;
  description: string;
  uri: string;
  spotifyUrl: string;
  durationMs: number;
  explicit: boolean;
  releaseDate: string;
  images: SpotifyImage[];
  resumePoint?: ResumePointDto | null;
  show?: ShowSummaryDto;
}

export interface ShowDto extends ShowSummaryDto {
  description: string;
  totalEpisodes: number;
  explicit: boolean;
  episodes?: PaginatedResponse<EpisodeDto>;
}

export interface ChapterSummaryDto {
  id: string;
  name: string;
  uri: string;
  spotifyUrl: string;
  durationMs: number;
  chapterNumber: number;
  releaseDate: string;
  resumePoint?: ResumePointDto | null;
}

export interface AudiobookDto {
  id: string;
  name: string;
  description: string;
  authors: string[];
  narrators: string[];
  publisher: string;
  uri: string;
  spotifyUrl: string;
  images: SpotifyImage[];
  totalChapters: number;
  explicit: boolean;
  chapters?: PaginatedResponse<ChapterSummaryDto>;
}

export interface PlaylistOwnerDto {
  id: string;
  displayName: string | null;
  spotifyUrl: string | null;
}

export interface PlaylistSummaryDto {
  id: string;
  name: string;
  description: string;
  uri: string;
  spotifyUrl: string;
  images: SpotifyImage[];
  owner: PlaylistOwnerDto;
  isPublic: boolean | null;
  collaborative: boolean;
  totalTracks: number;
  snapshotId: string;
}

export interface PlaylistItemDto {
  addedAt: string | null;
  addedById: string | null;
  isLocal: boolean;
  itemType: 'track' | 'episode';
  track: TrackDto | null;
  episode: EpisodeDto | null;
}

export interface PlaylistDetailDto extends PlaylistSummaryDto {
  followersTotal?: number;
  canEdit: boolean;
  items: PaginatedResponse<PlaylistItemDto>;
}

export interface DeviceDto {
  id: string | null;
  name: string;
  type: string;
  isActive: boolean;
  isRestricted: boolean;
  isPrivateSession: boolean;
  volumePercent: number | null;
  supportsVolume: boolean;
}

export interface PlaybackContextDto {
  type: string;
  uri: string;
  spotifyUrl: string | null;
  name?: string | null;
}

export interface PlaybackDisallowsDto {
  pausing?: boolean;
  resuming?: boolean;
  seeking?: boolean;
  skippingNext?: boolean;
  skippingPrev?: boolean;
  togglingShuffle?: boolean;
  togglingRepeatContext?: boolean;
  togglingRepeatTrack?: boolean;
  transferringPlayback?: boolean;
}

export interface PlaybackStateDto {
  isPlaying: boolean;
  timestamp: number;
  progressMs: number | null;
  shuffleState: boolean;
  repeatState: 'off' | 'track' | 'context';
  currentlyPlayingType: 'track' | 'episode' | 'ad' | 'unknown';
  device: DeviceDto | null;
  context: PlaybackContextDto | null;
  item: TrackDto | EpisodeDto | null;
  itemType: 'track' | 'episode' | null;
  disallows: PlaybackDisallowsDto;
}

export interface QueueItemDto {
  itemType: 'track' | 'episode';
  item: TrackDto | EpisodeDto;
}

export interface QueueDto {
  currentlyPlaying: TrackDto | EpisodeDto | null;
  currentlyPlayingType: 'track' | 'episode' | null;
  queue: QueueItemDto[];
}

export interface RecentPlayDto {
  playedAt: string;
  track: TrackDto;
  context: PlaybackContextDto | null;
}

export interface SearchResultsDto {
  query: string;
  tracks: TrackDto[];
  artists: ArtistDto[];
  albums: AlbumSummaryDto[];
  playlists: PlaylistSummaryDto[];
  shows: ShowDto[];
  episodes: EpisodeDto[];
  audiobooks: AudiobookDto[];
}

export interface UserProfileDto {
  id: string;
  spotifyUserId: string;
  displayName: string | null;
  email: string | null;
  country: string | null;
  product: string | null;
  avatarUrl: string | null;
  isPremium: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  grantedScopes: string[];
  refreshTokenExpiresAt: string | null;
  refreshTokenExpiringSoon: boolean;
}

export interface UserPreferencesDto {
  defaultTimeRange: TimeRange;
  legibilityMode: boolean;
  reduceMotion: boolean;
  keyboardShortcuts: boolean;
  snapshotsEnabled: boolean;
  analyticsConsent: boolean;
}

export interface SessionInfoDto {
  id: string;
  deviceLabel: string | null;
  createdAt: string;
  lastSeenAt: string;
  idleExpiresAt: string;
  absoluteExpiresAt: string;
  isCurrent: boolean;
}

export interface SnapshotDeltaDto {
  /** Positive means moved up (better rank), negative means moved down, null if unchanged or unavailable */
  delta: number | null;
  isNew: boolean;
}

export interface GenreRankDto {
  genre: string;
  count: number;
  weight: number;
  sharePercent: number;
  /** Exact count of top tracks in this genre for the selected range */
  trackCount: number;
  /** Exact summed durationMs of those top tracks in this genre */
  totalDurationMs: number;
  /** Exact count of logged timestamped plays in this genre within the selected range */
  loggedPlayCount: number;
  /** Exact summed durationMs of logged plays in this genre within the selected range */
  loggedDurationMs: number;
  topArtists: ArtistSummaryDto[];
}

export interface TopGenresResponseDto {
  range: TimeRange;
  items: GenreRankDto[];
  artistSampleSize: number;
  trackSampleSize: number;
  totalTrackDurationMs: number;
  loggedPlaysCount: number;
  loggedDurationMs: number;
  totalGenreMentions: number;
  source: 'spotify' | 'itunes' | 'none';
  historySource: 'archived_history' | 'spotify_recent_50';
}

export interface TopAlbumInsightDto {
  id: string;
  name: string;
  uri: string;
  spotifyUrl: string;
  artistNames: string;
  releaseDate: string;
  imageUrl: string | null;
  trackCount: number;
  score: number;
}

export interface DecadeCountDto {
  decade: string;
  count: number;
  percent: number;
}

export interface ReplayTrackDto {
  track: TrackDto;
  playCount: number;
}

export type MoodCategory =
  | 'energetic'
  | 'introspective'
  | 'soulful'
  | 'driven'
  | 'raw'
  | 'cinematic';

export interface EnrichedRecentPlayDto {
  playedAt: string;
  trackId: string;
  trackName: string;
  trackUri: string;
  artistId: string;
  artistName: string;
  durationMs: number;
  genre: string;
  mood: MoodCategory;
}

export interface HistoryCoverageDto {
  source: 'archived_history' | 'spotify_recent_50';
  windowDays: number;
  totalPlays: number;
  totalDurationMs: number;
  earliestPlayedAt: string | null;
  latestPlayedAt: string | null;
}

export interface ListeningInsightsDto {
  range: TimeRange;
  sampleTracks: number;
  uniqueArtists: number;
  uniqueAlbums: number;
  averageDurationMs: number;
  totalDurationMs: number;
  explicitPercent: number;
  shortestTrack: { id: string; name: string; artist: string; durationMs: number } | null;
  longestTrack: { id: string; name: string; artist: string; durationMs: number } | null;
  oldestTrack: { id: string; name: string; artist: string; releaseYear: number } | null;
  newestTrack: { id: string; name: string; artist: string; releaseYear: number } | null;
  decades: DecadeCountDto[];
  topAlbums: TopAlbumInsightDto[];
  mostReplayedRecent: ReplayTrackDto[];
  recentPlayedAt: string[];
  recentPlaysEnriched: EnrichedRecentPlayDto[];
  topGenres: GenreRankDto[];
  historyCoverage: HistoryCoverageDto;
}

export interface LyricLineDto {
  timeMs: number;
  text: string;
}

export interface LyricsResponseDto {
  found: boolean;
  instrumental: boolean;
  trackName: string;
  artistName: string;
  synced: LyricLineDto[];
  plain: string | null;
  source: 'lrclib' | 'none';
}

export interface PublicShareConfigDto {
  enabled: boolean;
  shareToken: string;
  shareUrl: string;
  headline: string | null;
  showNowPlaying: boolean;
  showRecent: boolean;
  showTopTracks: boolean;
  showTopArtists: boolean;
  showPlaylists: boolean;
  defaultTimeRange: TimeRange;
  updatedAt: string;
}

/**
 * Public read-only listening display payload served at /share/[token].
 * Strictly zero PII: no email, no country, no device name, no private playlists, no controls.
 */
export interface PublicShareDisplayDto {
  ownerDisplayName: string;
  ownerAvatarUrl: string | null;
  headline: string | null;
  defaultTimeRange: TimeRange;
  generatedAt: string;
  sections: {
    nowPlaying: boolean;
    recent: boolean;
    topTracks: boolean;
    topArtists: boolean;
    playlists: boolean;
  };
  nowPlaying: {
    isPlaying: boolean;
    progressMs: number | null;
    item: TrackDto | EpisodeDto | null;
    itemType: 'track' | 'episode' | null;
  } | null;
  recent: RecentPlayDto[];
  topTracks: TrackDto[];
  topArtists: ArtistDto[];
  playlists: PlaylistSummaryDto[];
}

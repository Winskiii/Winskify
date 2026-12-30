'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, humanizeApiError } from '@/lib/query/api';
import {
  formatDuration,
  getArtistNames,
  getBestImageUrl,
} from '@/lib/query/format';
import {
  usePlayerAction,
  usePlayerRuntime,
  usePlayerState,
} from '@/lib/query/usePlayerState';
import { useToggleSaved } from '@/lib/query/useSaved';
import { useSavedMap } from '@/app/(app)/_components/useSavedMap';
import { CatalogGrid } from '@/components/catalog/CatalogGrid';
import { GridCard } from '@/components/catalog/GridCard';
import { TrackList } from '@/components/catalog/TrackList';
import { SpotifyAttribution } from '@/components/chrome/SpotifyAttribution';
import { ItemActionMenu } from '@/components/menus/ItemActionMenu';
import { Input } from '@/components/ui/Input';
import { Icon } from '@/components/ui/Icon';
import { Segmented } from '@/components/ui/Segmented';
import { WarningNotice } from '@/components/ui/WarningTriangle';
import type { SearchResultsDto } from '@/lib/types/spotify-dto';

const RECENT_SEARCHES_KEY = 'winskify:recent-searches';
const MAX_RECENT_SEARCHES = 8;

function loadRecentSearches(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === 'string' && v.trim().length >= 2)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

function saveRecentSearches(items: readonly string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      RECENT_SEARCHES_KEY,
      JSON.stringify(items.slice(0, MAX_RECENT_SEARCHES))
    );
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export type SearchFilterType =
  | 'all'
  | 'track'
  | 'artist'
  | 'album'
  | 'playlist'
  | 'show'
  | 'episode'
  | 'audiobook';

export interface SearchClientProps {
  initialQuery: string;
  initialType: SearchFilterType;
}

const ALL_TYPES_PARAM = 'track,artist,album,playlist,show,episode,audiobook';

export function SearchClient({ initialQuery, initialType }: SearchClientProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { isPremium } = usePlayerRuntime();
  const { data: playerState } = usePlayerState();
  const { mutatePlayerAction } = usePlayerAction();
  const { toggleSaved } = useToggleSaved();

  const [inputValue, setInputValue] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery.trim());
  const [filterType, setFilterType] = useState<SearchFilterType>(initialType);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  useEffect(() => {
    setRecentSearches(loadRecentSearches());
  }, []);

  // Focus input on `/` key when not typing in an input
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Debounce 300ms and sync URL (?q=&type=) without triggering an RSC round-trip
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const trimmed = inputValue.trim();
      setDebouncedQuery(trimmed);

      const params = new URLSearchParams();
      if (trimmed) params.set('q', trimmed);
      if (filterType !== 'all') params.set('type', filterType);
      const qs = params.toString();
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', qs ? `/search?${qs}` : '/search');
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [inputValue, filterType]);

  const canSearch = debouncedQuery.length >= 2;
  const typesParam = filterType === 'all' ? ALL_TYPES_PARAM : filterType;

  const searchQuery = useQuery<SearchResultsDto, Error>({
    queryKey: ['search', debouncedQuery, typesParam],
    enabled: canSearch,
    queryFn: () => {
      const params = new URLSearchParams({
        q: debouncedQuery,
        types: typesParam,
        limit: '10',
      });
      return apiFetch<SearchResultsDto>(`/api/search?${params.toString()}`);
    },
    staleTime: 30_000,
  });

  const data = searchQuery.data;

  // Record successful searches into local recent search history
  useEffect(() => {
    if (!canSearch || !data) return;
    const normalized = debouncedQuery.trim();
    if (normalized.length < 2) return;
    setRecentSearches((prev) => {
      const next = [
        normalized,
        ...prev.filter((q) => q.toLowerCase() !== normalized.toLowerCase()),
      ].slice(0, MAX_RECENT_SEARCHES);
      saveRecentSearches(next);
      return next;
    });
  }, [canSearch, data, debouncedQuery]);

  const handleRemoveRecent = (term: string) => {
    setRecentSearches((prev) => {
      const next = prev.filter((q) => q !== term);
      saveRecentSearches(next);
      return next;
    });
  };

  const handleClearRecents = () => {
    setRecentSearches([]);
    saveRecentSearches([]);
  };
  const trackUris = useMemo(
    () => (data?.tracks ?? []).map((t) => t.uri),
    [data?.tracks]
  );
  const savedMap = useSavedMap(trackUris, Boolean(data && data.tracks.length > 0));

  const totalCount = data
    ? data.tracks.length +
      data.artists.length +
      data.albums.length +
      data.playlists.length +
      data.shows.length +
      data.episodes.length +
      data.audiobooks.length
    : 0;

  return (
    <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[33px] flex flex-col gap-[33px]">
      <div className="flex flex-wrap items-baseline justify-between gap-[15px]">
        <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">search</h1>
        <SpotifyAttribution surface="canvas" showText />
      </div>

      {/* Search input + type filters */}
      <div className="flex flex-col gap-[22px] border-t border-b border-ink-black py-[22px]">
        <Input
          ref={inputRef}
          type="search"
          label="catalog query"
          placeholder="search tracks, artists, albums, playlists… (press / to focus)"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          helperText={
            inputValue.trim().length === 1
              ? 'type at least 2 characters to search.'
              : 'up to 10 results per category.'
          }
        />

        <div className="overflow-x-auto">
          <Segmented
            ariaLabel="search result filter"
            value={filterType}
            onChange={setFilterType}
            options={[
              { value: 'all', label: 'all' },
              { value: 'track', label: 'tracks' },
              { value: 'artist', label: 'artists' },
              { value: 'album', label: 'albums' },
              { value: 'playlist', label: 'playlists' },
              { value: 'show', label: 'shows' },
              { value: 'episode', label: 'episodes' },
              { value: 'audiobook', label: 'audiobooks' },
            ]}
          />
        </div>

        {recentSearches.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="mono-label text-[10px] text-graphite-ink">RECENT</span>
            {recentSearches.map((term) => (
              <span
                key={term}
                className="inline-flex items-center rounded-[5px] bg-surface-white border border-steel-gray text-[12px] text-ink-black overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => {
                    setInputValue(term);
                    setDebouncedQuery(term);
                  }}
                  className="px-2.5 py-1 hover:bg-canvas-mist transition-colors cursor-pointer"
                >
                  {term}
                </button>
                <button
                  type="button"
                  aria-label={`remove ${term} from recent searches`}
                  onClick={() => handleRemoveRecent(term)}
                  className="px-1.5 py-1 text-graphite-ink hover:text-ink-black hover:bg-canvas-mist border-l border-steel-gray/70 cursor-pointer"
                >
                  <Icon name="close" size={11} />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={handleClearRecents}
              className="mono-label text-[10px] text-graphite-ink hover:text-ink-black underline underline-offset-4 ml-1 cursor-pointer"
            >
              clear all
            </button>
          </div>
        ) : null}
      </div>

      {searchQuery.isError ? (
        <WarningNotice message={humanizeApiError(searchQuery.error)} />
      ) : !canSearch ? (
        <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
          enter at least 2 characters to search the spotify catalog.
        </p>
      ) : searchQuery.isLoading ? (
        <TrackList loading skeletonCount={6} items={[]} />
      ) : totalCount === 0 ? (
        <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink py-[22px] border-b border-steel-gray">
          nothing matched &ldquo;{debouncedQuery}&rdquo;.
        </p>
      ) : (
        <div className="flex flex-col gap-[66px]">
          {/* Tracks */}
          {data && data.tracks.length > 0 ? (
            <section aria-label="tracks results" className="flex flex-col gap-[15px]">
              <div className="flex items-baseline justify-between border-b border-ink-black pb-2">
                <h2 className="text-[19px] leading-[1.15] font-light text-ink-black">
                  tracks
                </h2>
                <span className="mono-label text-graphite-ink">
                  {data.tracks.length} RESULTS
                </span>
              </div>
              <TrackList
                currentTrackUri={playerState?.item?.uri ?? null}
                items={data.tracks.map((track) => {
                  const isSaved = Boolean(savedMap[track.uri]);
                  return {
                    key: track.id,
                    track,
                    isSaved,
                    onToggleSave: () =>
                      toggleSaved({
                        uri: track.uri,
                        currentlySaved: isSaved,
                        label: track.name,
                      }),
                    onPlay: isPremium
                      ? () => mutatePlayerAction({ action: 'play', uris: [track.uri] })
                      : undefined,
                    actionMenu: (
                      <ItemActionMenu
                        itemType="track"
                        id={track.id}
                        name={track.name}
                        uri={track.uri}
                        spotifyUrl={track.spotifyUrl}
                      />
                    ),
                  };
                })}
              />
            </section>
          ) : null}

          {/* Artists */}
          {data && data.artists.length > 0 ? (
            <CatalogGrid title="artists" columns={3}>
              {data.artists.map((artist) => (
                <GridCard
                  key={artist.id}
                  title={artist.name}
                  subtitle={artist.genres.slice(0, 2).join(', ') || undefined}
                  imageUrl={getBestImageUrl(artist.images, 400)}
                  href={`/artist/${artist.id}`}
                  spotifyUrl={artist.spotifyUrl}
                  onPlay={
                    isPremium
                      ? () =>
                          mutatePlayerAction({
                            action: 'play',
                            contextUri: artist.uri,
                          })
                      : undefined
                  }
                  actionMenu={
                    <ItemActionMenu
                      itemType="artist"
                      id={artist.id}
                      name={artist.name}
                      uri={artist.uri}
                      spotifyUrl={artist.spotifyUrl}
                    />
                  }
                />
              ))}
            </CatalogGrid>
          ) : null}

          {/* Albums */}
          {data && data.albums.length > 0 ? (
            <CatalogGrid title="albums" columns={3}>
              {data.albums.map((album) => (
                <GridCard
                  key={album.id}
                  title={album.name}
                  subtitle={`${getArtistNames(album.artists)}${album.releaseDate ? ` · ${album.releaseDate.slice(0, 4)}` : ''}`}
                  imageUrl={getBestImageUrl(album.images, 400)}
                  href={`/album/${album.id}`}
                  spotifyUrl={album.spotifyUrl}
                  onPlay={
                    isPremium
                      ? () =>
                          mutatePlayerAction({
                            action: 'play',
                            contextUri: album.uri,
                          })
                      : undefined
                  }
                  actionMenu={
                    <ItemActionMenu
                      itemType="album"
                      id={album.id}
                      name={album.name}
                      uri={album.uri}
                      spotifyUrl={album.spotifyUrl}
                    />
                  }
                />
              ))}
            </CatalogGrid>
          ) : null}

          {/* Playlists */}
          {data && data.playlists.length > 0 ? (
            <CatalogGrid title="playlists" columns={3}>
              {data.playlists.map((playlist) => (
                <GridCard
                  key={playlist.id}
                  title={playlist.name}
                  subtitle={`${playlist.totalTracks} tracks · ${playlist.owner.displayName ?? playlist.owner.id}`}
                  imageUrl={getBestImageUrl(playlist.images, 400)}
                  href={`/playlists/${playlist.id}`}
                  spotifyUrl={playlist.spotifyUrl}
                  onPlay={
                    isPremium
                      ? () =>
                          mutatePlayerAction({
                            action: 'play',
                            contextUri: playlist.uri,
                          })
                      : undefined
                  }
                  actionMenu={
                    <ItemActionMenu
                      itemType="playlist"
                      id={playlist.id}
                      name={playlist.name}
                      uri={playlist.uri}
                      spotifyUrl={playlist.spotifyUrl}
                    />
                  }
                />
              ))}
            </CatalogGrid>
          ) : null}

          {/* Shows */}
          {data && data.shows.length > 0 ? (
            <CatalogGrid title="shows" columns={3}>
              {data.shows.map((show) => (
                <GridCard
                  key={show.id}
                  title={show.name}
                  subtitle={show.publisher}
                  imageUrl={getBestImageUrl(show.images, 400)}
                  href={`/show/${show.id}`}
                  spotifyUrl={show.spotifyUrl}
                  onPlay={
                    isPremium
                      ? () =>
                          mutatePlayerAction({
                            action: 'play',
                            contextUri: show.uri,
                          })
                      : undefined
                  }
                  actionMenu={
                    <ItemActionMenu
                      itemType="show"
                      id={show.id}
                      name={show.name}
                      uri={show.uri}
                      spotifyUrl={show.spotifyUrl}
                    />
                  }
                />
              ))}
            </CatalogGrid>
          ) : null}

          {/* Episodes */}
          {data && data.episodes.length > 0 ? (
            <CatalogGrid title="episodes" columns={3}>
              {data.episodes.map((ep) => (
                <GridCard
                  key={ep.id}
                  title={ep.name}
                  subtitle={`${ep.releaseDate} · ${formatDuration(ep.durationMs)}`}
                  imageUrl={getBestImageUrl(
                    ep.images.length > 0 ? ep.images : ep.show?.images,
                    400
                  )}
                  href={ep.show ? `/show/${ep.show.id}` : undefined}
                  spotifyUrl={ep.spotifyUrl}
                  onPlay={
                    isPremium
                      ? () => mutatePlayerAction({ action: 'play', uris: [ep.uri] })
                      : undefined
                  }
                  actionMenu={
                    <ItemActionMenu
                      itemType="episode"
                      id={ep.id}
                      name={ep.name}
                      uri={ep.uri}
                      spotifyUrl={ep.spotifyUrl}
                    />
                  }
                />
              ))}
            </CatalogGrid>
          ) : null}

          {/* Audiobooks */}
          {data && data.audiobooks.length > 0 ? (
            <CatalogGrid title="audiobooks" columns={3}>
              {data.audiobooks.map((book) => (
                <GridCard
                  key={book.id}
                  title={book.name}
                  subtitle={book.authors.join(', ') || book.publisher}
                  imageUrl={getBestImageUrl(book.images, 400)}
                  href={`/audiobook/${book.id}`}
                  spotifyUrl={book.spotifyUrl}
                  onPlay={
                    isPremium
                      ? () =>
                          mutatePlayerAction({
                            action: 'play',
                            contextUri: book.uri,
                          })
                      : undefined
                  }
                  actionMenu={
                    <ItemActionMenu
                      itemType="audiobook"
                      id={book.id}
                      name={book.name}
                      uri={book.uri}
                      spotifyUrl={book.spotifyUrl}
                    />
                  }
                />
              ))}
            </CatalogGrid>
          ) : null}
        </div>
      )}
    </div>
  );
}

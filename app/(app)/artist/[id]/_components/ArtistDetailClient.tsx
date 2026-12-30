'use client';

import { useMemo } from 'react';
import Image from 'next/image';
import { formatTotalDuration, getBestImageUrl } from '@/lib/query/format';
import {
  usePlayerAction,
  usePlayerRuntime,
  usePlayerState,
} from '@/lib/query/usePlayerState';
import { useFollowTarget, useToggleSaved } from '@/lib/query/useSaved';
import { useSavedMap } from '@/app/(app)/_components/useSavedMap';
import { CatalogGrid } from '@/components/catalog/CatalogGrid';
import { GridCard } from '@/components/catalog/GridCard';
import { TrackList } from '@/components/catalog/TrackList';
import {
  OpenInSpotifyLink,
  SpotifyAttribution,
} from '@/components/chrome/SpotifyAttribution';
import { ItemActionMenu } from '@/components/menus/ItemActionMenu';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import type {
  AlbumSummaryDto,
  ArtistDto,
  TrackDto,
} from '@/lib/types/spotify-dto';

export interface ArtistDetailClientProps {
  artist: ArtistDto;
  albums: AlbumSummaryDto[];
  topTracks: TrackDto[];
  topTracksAvailable: boolean;
  topTracksSource?: 'spotify' | 'spotify_search' | 'itunes' | 'none';
  listeningStats?: { loggedPlayCount: number; loggedDurationMs: number };
  initialFollowing: boolean;
}

export function ArtistDetailClient({
  artist,
  albums,
  topTracks,
  topTracksAvailable,
  topTracksSource = 'spotify',
  listeningStats,
  initialFollowing,
}: ArtistDetailClientProps) {
  const { isPremium } = usePlayerRuntime();
  const { data: playerState } = usePlayerState();
  const { mutatePlayerAction } = usePlayerAction();
  const { following, toggleFollow, isPending } = useFollowTarget(initialFollowing);
  const { toggleSaved } = useToggleSaved();

  const playableSpotifyTracks = useMemo(
    () => topTracks.filter((t) => !t.isLocal && t.uri.startsWith('spotify:track:')),
    [topTracks]
  );
  const trackUris = useMemo(() => playableSpotifyTracks.map((t) => t.uri), [playableSpotifyTracks]);
  const savedMap = useSavedMap(trackUris, topTracksAvailable && trackUris.length > 0);

  const imageUrl = getBestImageUrl(artist.images, 480);

  return (
    <div className="w-full flex flex-col">
      {/* Full-bleed Carbon header */}
      <section
        data-surface="carbon"
        className="w-full bg-carbon text-canvas-mist py-[33px] md:py-[66px]"
      >
        <div className="max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] grid grid-cols-1 md:grid-cols-[240px_1fr] gap-[33px] items-end">
          {/* Square artist portrait (0px radius per Design Brief) */}
          <div className="w-[240px] h-[240px] bg-carbon border border-canvas-mist/15 shrink-0 overflow-hidden relative">
            {imageUrl ? (
              <Image
                src={imageUrl}
                alt={artist.name}
                width={240}
                height={240}
                priority
                className="w-[240px] h-[240px] object-cover block"
              />
            ) : (
              <div
                className="w-full h-full flex items-center justify-center text-graphite"
                aria-hidden="true"
              >
                <Icon name="disc" size={36} />
              </div>
            )}
          </div>

          <div className="flex flex-col items-start gap-[15px] min-w-0">
            <div className="w-full flex flex-wrap items-center justify-between gap-[15px]">
              <p className="mono-label text-graphite">ARTIST</p>
              <SpotifyAttribution surface="carbon" showText={false} />
            </div>

            <h1 className="text-[26px] sm:text-[40px] leading-[1.11] font-light text-canvas-mist break-words">
              {artist.name}
            </h1>

            <p className="text-[13px] leading-[1.5] font-thin text-graphite">
              {artist.genres.length > 0 ? artist.genres.slice(0, 4).join(', ') : null}
              {artist.followersTotal !== undefined
                ? `${artist.genres.length > 0 ? ' · ' : ''}${artist.followersTotal.toLocaleString('en-US')} followers`
                : null}
              {listeningStats && listeningStats.loggedPlayCount > 0
                ? `${artist.genres.length > 0 || artist.followersTotal !== undefined ? ' · ' : ''}${formatTotalDuration(listeningStats.loggedDurationMs)} listened (${listeningStats.loggedPlayCount} ${listeningStats.loggedPlayCount === 1 ? 'play' : 'plays'})`
                : null}
            </p>

            <div className="flex flex-wrap items-center gap-[15px] pt-1">
              {isPremium ? (
                <Button
                  variant="on-dark"
                  onClick={() =>
                    mutatePlayerAction({ action: 'play', contextUri: artist.uri })
                  }
                >
                  <Icon name="play" size={14} filled />
                  <span>play</span>
                </Button>
              ) : null}

              <Button
                variant="on-dark-secondary"
                disabled={isPending}
                onClick={() => toggleFollow('artist', artist.id)}
              >
                <span>{following ? 'following' : 'follow'}</span>
              </Button>

              <OpenInSpotifyLink url={artist.spotifyUrl} surface="carbon" />
            </div>
          </div>
        </div>
      </section>

      {/* Top Tracks + Discography */}
      <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[66px] flex flex-col gap-[66px]">
        <section aria-label="top tracks" className="flex flex-col gap-[15px]">
          <div className="border-b border-ink-black pb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[19px] leading-[1.15] font-light text-ink-black">
              top tracks
            </h2>
            {topTracksAvailable && topTracks.length > 0 ? (
              <span className="mono-label text-graphite-ink">
                {topTracks.length} TRACKS
                {topTracksSource === 'spotify_search'
                  ? ' · POPULAR ON SPOTIFY'
                  : topTracksSource === 'itunes'
                    ? ' · VIA APPLE CATALOG'
                    : ''}
              </span>
            ) : null}
          </div>

          {!topTracksAvailable || topTracks.length === 0 ? (
            <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink py-[15px] border-b border-steel-gray">
              no top tracks found for this artist right now.
            </p>
          ) : (
            <TrackList
              currentTrackUri={playerState?.item?.uri ?? null}
              emptyMessage="no top tracks available for this artist."
              onPlayFromDisplayed={
                isPremium
                  ? (displayedTracks, clickedIdx) => {
                      const uris = displayedTracks
                        .slice(clickedIdx, clickedIdx + 100)
                        .filter((t) => !t.isLocal && t.uri.startsWith('spotify:track:'))
                        .map((t) => t.uri);
                      if (uris.length > 0) {
                        mutatePlayerAction({ action: 'play', uris });
                      }
                    }
                  : undefined
              }
              items={topTracks.map((track, idx) => {
                const isSpotifyTrack = !track.isLocal && track.uri.startsWith('spotify:track:');
                const isSaved = isSpotifyTrack && Boolean(savedMap[track.uri]);
                return {
                  key: track.id,
                  track,
                  isSaved,
                  onToggleSave: isSpotifyTrack
                    ? () =>
                        toggleSaved({
                          uri: track.uri,
                          currentlySaved: isSaved,
                          label: track.name,
                        })
                    : undefined,
                  onPlay:
                    isPremium && isSpotifyTrack
                      ? () =>
                          mutatePlayerAction({
                            action: 'play',
                            uris: topTracks
                              .slice(idx, idx + 100)
                              .filter((t) => !t.isLocal && t.uri.startsWith('spotify:track:'))
                              .map((t) => t.uri),
                          })
                      : undefined,
                  actionMenu: (
                    <ItemActionMenu
                      itemType="track"
                      id={track.id}
                      name={track.name}
                      uri={track.uri}
                      spotifyUrl={track.spotifyUrl}
                      isLocal={!isSpotifyTrack}
                    />
                  ),
                };
              })}
            />
          )}
        </section>

        <CatalogGrid
          title="albums & singles"
          columns={3}
          emptyMessage="no releases found for this artist."
        >
          {albums.map((album) => (
            <GridCard
              key={album.id}
              title={album.name}
              subtitle={`${album.albumType} · ${album.releaseDate.slice(0, 4)}`}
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
      </div>
    </div>
  );
}

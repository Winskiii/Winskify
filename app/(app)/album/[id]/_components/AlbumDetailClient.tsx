'use client';

import { useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  formatTotalDuration,
  getBestImageUrl,
} from '@/lib/query/format';
import {
  usePlayerAction,
  usePlayerRuntime,
  usePlayerState,
} from '@/lib/query/usePlayerState';
import { useIsSaved, useToggleSaved } from '@/lib/query/useSaved';
import { useSavedMap } from '@/app/(app)/_components/useSavedMap';
import { TrackList } from '@/components/catalog/TrackList';
import {
  OpenInSpotifyLink,
  SpotifyAttribution,
} from '@/components/chrome/SpotifyAttribution';
import { ItemActionMenu } from '@/components/menus/ItemActionMenu';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import type { AlbumDto } from '@/lib/types/spotify-dto';

export interface AlbumDetailClientProps {
  album: AlbumDto;
}

export function AlbumDetailClient({ album }: AlbumDetailClientProps) {
  const { isPremium } = usePlayerRuntime();
  const { data: playerState } = usePlayerState();
  const { mutatePlayerAction } = usePlayerAction();
  const { isSaved: albumSaved } = useIsSaved(album.uri);
  const { toggleSaved } = useToggleSaved();

  const tracks = useMemo(() => album.tracks?.items ?? [], [album.tracks?.items]);
  const trackUris = useMemo(() => tracks.map((t) => t.uri), [tracks]);
  const savedMap = useSavedMap(trackUris);

  const totalDurationMs = useMemo(
    () => tracks.reduce((sum, t) => sum + (t.durationMs || 0), 0),
    [tracks]
  );

  const coverUrl = getBestImageUrl(album.images, 480);

  return (
    <div className="w-full flex flex-col">
      {/* Full-bleed Carbon header */}
      <section
        data-surface="carbon"
        className="w-full bg-carbon text-canvas-mist py-[33px] md:py-[66px]"
      >
        <div className="max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] grid grid-cols-1 md:grid-cols-[240px_1fr] gap-[33px] items-end">
          <div className="w-[240px] h-[240px] bg-carbon border border-canvas-mist/15 shrink-0 overflow-hidden relative">
            {coverUrl ? (
              <Image
                src={coverUrl}
                alt={album.name}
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
              <p className="mono-label text-graphite">
                {album.albumType.toUpperCase()} · {album.releaseDate}
              </p>
              <SpotifyAttribution surface="carbon" showText={false} />
            </div>

            <h1 className="text-[26px] sm:text-[40px] leading-[1.11] font-light text-canvas-mist break-words">
              {album.name}
            </h1>

            <p className="text-[13px] leading-[1.5] font-thin text-graphite">
              {album.artists.map((artist, idx) => (
                <span key={artist.id}>
                  {idx > 0 ? ', ' : ''}
                  <Link
                    href={`/artist/${artist.id}`}
                    className="text-canvas-mist underline decoration-canvas-mist/60 hover:decoration-canvas-mist underline-offset-4"
                  >
                    {artist.name}
                  </Link>
                </span>
              ))}
              {' · '}
              {album.totalTracks} tracks
              {totalDurationMs > 0 ? ` · ${formatTotalDuration(totalDurationMs)}` : ''}
            </p>

            <div className="flex flex-wrap items-center gap-[15px] pt-1">
              {isPremium ? (
                <Button
                  variant="on-dark"
                  onClick={() =>
                    mutatePlayerAction({ action: 'play', contextUri: album.uri })
                  }
                >
                  <Icon name="play" size={14} filled />
                  <span>play</span>
                </Button>
              ) : null}

              <Button
                variant="on-dark-secondary"
                onClick={() =>
                  toggleSaved({
                    uri: album.uri,
                    currentlySaved: albumSaved,
                    label: album.name,
                  })
                }
              >
                <Icon name="heart" size={14} filled={albumSaved} />
                <span>{albumSaved ? 'saved' : 'save album'}</span>
              </Button>

              <OpenInSpotifyLink url={album.spotifyUrl} surface="carbon" />
            </div>
          </div>
        </div>
      </section>

      {/* Tracklist + credits */}
      <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[33px] flex flex-col gap-[33px]">
        <TrackList
          showArtwork={false}
          showAlbum={false}
          currentTrackUri={playerState?.item?.uri ?? null}
          emptyMessage="no tracks listed for this album."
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
          items={tracks.map((track, idx) => {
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
                ? () =>
                    mutatePlayerAction({
                      action: 'play',
                      uris: tracks.slice(idx, idx + 100).map((t) => t.uri),
                    })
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

        {(album.label || (album.copyrights && album.copyrights.length > 0)) ? (
          <div className="border-t border-steel-gray pt-[15px] flex flex-col gap-1 text-[13px] leading-[1.5] font-thin text-graphite-ink">
            {album.label ? <p>{album.label}</p> : null}
            {album.copyrights?.map((line, idx) => (
              <p key={idx}>{line}</p>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

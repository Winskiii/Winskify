'use client';

import Link from 'next/link';
import {
  usePlayerAction,
  usePlayerRuntime,
  usePlayerState,
} from '@/lib/query/usePlayerState';
import { getBestImageUrl } from '@/lib/query/format';
import { HeroBand } from '@/components/catalog/HeroBand';
import { CatalogGrid } from '@/components/catalog/CatalogGrid';
import { GridCard } from '@/components/catalog/GridCard';
import { ItemActionMenu } from '@/components/menus/ItemActionMenu';
import { Button } from '@/components/ui/Button';
import type {
  PlaybackStateDto,
  PlaylistSummaryDto,
  RecentPlayDto,
  SnapshotDeltaDto,
  TrackDto,
} from '@/lib/types/spotify-dto';

export interface DashboardClientProps {
  initialPlayback: PlaybackStateDto | null;
  recent: RecentPlayDto[];
  topTracks: TrackDto[];
  topTrackDeltas?: Record<string, SnapshotDeltaDto>;
  playlists: PlaylistSummaryDto[];
  shareEnabled: boolean;
  shareToken: string;
}

export function DashboardClient({
  initialPlayback,
  recent,
  topTracks,
  topTrackDeltas,
  playlists,
  shareEnabled,
  shareToken,
}: DashboardClientProps) {
  const { isPremium, setDevicePickerOpen } = usePlayerRuntime();
  const { data: livePlayback } = usePlayerState();
  const { mutatePlayerAction } = usePlayerAction();

  const playback = livePlayback !== undefined ? livePlayback : initialPlayback;
  const activeItem = playback?.item ?? null;
  const lastPlayed = recent[0]?.track ?? null;

  const heroItem = activeItem ?? lastPlayed;
  const isNowPlaying = Boolean(activeItem);
  const heroEyebrow = isNowPlaying
    ? playback?.isPlaying
      ? playback.device?.name
        ? `NOW PLAYING · ${playback.device.name.toUpperCase()}`
        : 'NOW PLAYING'
      : playback?.device?.name
        ? `PAUSED · ${playback.device.name.toUpperCase()}`
        : 'PAUSED'
    : 'LAST PLAYED';

  const handleHeroPlay = () => {
    if (!isPremium) return;
    if (isNowPlaying) {
      mutatePlayerAction({ action: playback?.isPlaying ? 'pause' : 'play' });
    } else if (lastPlayed) {
      mutatePlayerAction({ action: 'play', uris: [lastPlayed.uri] });
    }
  };

  return (
    <div className="w-full flex flex-col">
      <h1 className="sr-only">Winskify dashboard</h1>

      {/* Now-Playing / Last-Played Carbon HeroBand */}
      <HeroBand
        eyebrow={heroEyebrow}
        item={heroItem}
        context={isNowPlaying ? playback?.context : recent[0]?.context}
        isPlaying={Boolean(isNowPlaying && playback?.isPlaying)}
        onPlay={isPremium && heroItem ? handleHeroPlay : undefined}
        playLabel={isNowPlaying ? (playback?.isPlaying ? 'pause' : 'resume') : 'resume'}
        extraActions={
          <div className="flex items-center gap-[15px]">
            <Link
              href="/player"
              className="text-[13px] leading-[1.5] font-thin text-canvas-mist hover:underline underline-offset-4"
            >
              open player →
            </Link>
            {!heroItem && isPremium ? (
              <Button
                variant="on-dark-secondary"
                size="sm"
                onClick={() => setDevicePickerOpen(true)}
              >
                pick device
              </Button>
            ) : null}
          </div>
        }
      />

      {/* Catalogue sections */}
      <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[66px] flex flex-col gap-[66px]">
        {/* Recently Played 6-col strip */}
        <CatalogGrid
          title="recently played"
          seeAllHref="/recent"
          seeAllLabel="see all →"
          columns={6}
          emptyMessage="no recently played tracks yet."
        >
          {recent.slice(0, 6).map((entry, idx) => (
            <GridCard
              key={`${entry.track.id}-${entry.playedAt}-${idx}`}
              title={entry.track.name}
              subtitleNode={
                entry.track.artists.length > 0 ? (
                  <>
                    {entry.track.artists.map((artist, aIdx) => (
                      <span key={`${artist.id || artist.name}-${aIdx}`}>
                        {artist.id ? (
                          <Link
                            href={`/artist/${artist.id}`}
                            className="hover:text-ink-black hover:underline underline-offset-4"
                          >
                            {artist.name}
                          </Link>
                        ) : (
                          <span>{artist.name}</span>
                        )}
                        {aIdx < entry.track.artists.length - 1 ? ', ' : ''}
                      </span>
                    ))}
                  </>
                ) : null
              }
              imageUrl={getBestImageUrl(entry.track.album.images, 300)}
              href={entry.track.album.id ? `/album/${entry.track.album.id}` : undefined}
              spotifyUrl={entry.track.spotifyUrl}
              compact
              onPlay={
                isPremium
                  ? () => mutatePlayerAction({ action: 'play', uris: [entry.track.uri] })
                  : undefined
              }
              actionMenu={
                <ItemActionMenu
                  itemType="track"
                  id={entry.track.id}
                  name={entry.track.name}
                  uri={entry.track.uri}
                  spotifyUrl={entry.track.spotifyUrl}
                />
              }
            />
          ))}
        </CatalogGrid>

        {/* Top This Month 3-col grid with ranks */}
        <CatalogGrid
          title="top this month"
          seeAllHref="/stats?type=tracks&range=short_term"
          seeAllLabel="see stats →"
          columns={3}
          emptyMessage="no top tracks recorded for the last 4 weeks."
        >
          {topTracks.slice(0, 6).map((track, idx) => (
            <GridCard
              key={track.id}
              rank={idx + 1}
              delta={topTrackDeltas?.[track.id] ?? null}
              title={track.name}
              subtitleNode={
                track.artists.length > 0 ? (
                  <>
                    {track.artists.map((artist, aIdx) => (
                      <span key={`${artist.id || artist.name}-${aIdx}`}>
                        {artist.id ? (
                          <Link
                            href={`/artist/${artist.id}`}
                            className="hover:text-ink-black hover:underline underline-offset-4"
                          >
                            {artist.name}
                          </Link>
                        ) : (
                          <span>{artist.name}</span>
                        )}
                        {aIdx < track.artists.length - 1 ? ', ' : ''}
                      </span>
                    ))}
                  </>
                ) : null
              }
              imageUrl={getBestImageUrl(track.album.images, 400)}
              href={track.album.id ? `/album/${track.album.id}` : undefined}
              spotifyUrl={track.spotifyUrl}
              onPlay={
                isPremium
                  ? () => mutatePlayerAction({ action: 'play', uris: [track.uri] })
                  : undefined
              }
              actionMenu={
                <ItemActionMenu
                  itemType="track"
                  id={track.id}
                  name={track.name}
                  uri={track.uri}
                  spotifyUrl={track.spotifyUrl}
                />
              }
            />
          ))}
        </CatalogGrid>

        {/* Jump Back In 6-col playlists strip */}
        <CatalogGrid
          title="jump back in"
          seeAllHref="/playlists"
          seeAllLabel="see all →"
          columns={6}
          emptyMessage="no playlists found."
        >
          {playlists.slice(0, 6).map((playlist) => (
            <GridCard
              key={playlist.id}
              title={playlist.name}
              subtitle={`${playlist.totalTracks} tracks`}
              imageUrl={getBestImageUrl(playlist.images, 300)}
              href={`/playlists/${playlist.id}`}
              spotifyUrl={playlist.spotifyUrl}
              compact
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

        {/* Subtle ruled Public Share status strip */}
        <section
          aria-label="public display status"
          className="border-t border-b border-ink-black py-[15px] flex flex-wrap items-center justify-between gap-[15px]"
        >
          <div className="flex flex-wrap items-center gap-[15px]">
            <span className="mono-label text-ink-black">
              PUBLIC DISPLAY: {shareEnabled ? 'ON' : 'OFF'}
            </span>
            <span className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
              {shareEnabled
                ? 'unlisted read-only catalogue is live.'
                : 'private console only. enable sharing to publish a read-only catalogue.'}
            </span>
          </div>
          <div className="flex items-center gap-[15px]">
            {shareEnabled ? (
              <Link
                href={`/share/${shareToken}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[13px] leading-[1.5] font-thin text-link hover:underline underline-offset-4"
              >
                open public link →
              </Link>
            ) : null}
            <Link
              href="/settings#share"
              className="text-[13px] leading-[1.5] font-light text-ink-black hover:underline underline-offset-4"
            >
              configure →
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { apiFetch } from '@/lib/query/api';
import {
  TIME_RANGE_OPTIONS,
  getArtistNames,
  getBestImageUrl,
} from '@/lib/query/format';
import { TopNav } from '@/components/chrome/TopNav';
import { Footer } from '@/components/chrome/Footer';
import { ScrollToTopButton } from '@/components/chrome/ScrollToTopButton';
import { SpotifyAttribution } from '@/components/chrome/SpotifyAttribution';
import { HeroBand } from '@/components/catalog/HeroBand';
import { CatalogGrid } from '@/components/catalog/CatalogGrid';
import { GridCard } from '@/components/catalog/GridCard';
import { TrackList } from '@/components/catalog/TrackList';
import { Segmented } from '@/components/ui/Segmented';
import type {
  ArtistDto,
  PublicShareDisplayDto,
  TimeRange,
  TrackDto,
} from '@/lib/types/spotify-dto';

export interface PublicShareViewProps {
  token: string;
  initialData: PublicShareDisplayDto;
}

const NOW_PLAYING_POLL_MS = 20_000;

/**
 * Complete read-only teenage engineering catalogue page rendered at /share/[token].
 * Strictly zero mutating controls and strictly zero PII (no email, country, device name, or private playlists).
 */
export function PublicShareView({ token, initialData }: PublicShareViewProps) {
  const { sections } = initialData;

  const [nowPlaying, setNowPlaying] = useState<PublicShareDisplayDto['nowPlaying']>(
    initialData.nowPlaying
  );

  const initialTopType: 'tracks' | 'artists' = sections.topTracks ? 'tracks' : 'artists';
  const [topType, setTopType] = useState<'tracks' | 'artists'>(initialTopType);
  const [timeRange, setTimeRange] = useState<TimeRange>(initialData.defaultTimeRange);

  const [tracksByRange, setTracksByRange] = useState<Partial<Record<TimeRange, TrackDto[]>>>({
    [initialData.defaultTimeRange]: initialData.topTracks,
  });
  const [artistsByRange, setArtistsByRange] = useState<
    Partial<Record<TimeRange, ArtistDto[]>>
  >({
    [initialData.defaultTimeRange]: initialData.topArtists,
  });
  const [loadingTop, setLoadingTop] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Poll /api/share/[token]/now-playing every 20s while document is visible
  useEffect(() => {
    if (!sections.nowPlaying) return;

    const poll = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const next = await apiFetch<PublicShareDisplayDto['nowPlaying']>(
          `/api/share/${encodeURIComponent(token)}/now-playing`,
          { skipAuthRedirect: true }
        );
        if (mountedRef.current) {
          setNowPlaying(next);
        }
      } catch {
        // Quietly keep last known public state on transient errors
      }
    };

    const intervalId = window.setInterval(() => {
      void poll();
    }, NOW_PLAYING_POLL_MS);

    const onVisibility = () => {
      if (!document.hidden) {
        void poll();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sections.nowPlaying, token]);

  const fetchTopItems = useCallback(
    async (type: 'tracks' | 'artists', range: TimeRange) => {
      if (type === 'tracks' && tracksByRange[range]) return;
      if (type === 'artists' && artistsByRange[range]) return;

      setLoadingTop(true);
      try {
        const params = new URLSearchParams({ type, range });
        const res = await apiFetch<{
          items: TrackDto[] | ArtistDto[];
          range: TimeRange;
        }>(`/api/share/${encodeURIComponent(token)}/top?${params.toString()}`, {
          skipAuthRedirect: true,
        });

        if (!mountedRef.current) return;
        if (type === 'tracks') {
          setTracksByRange((prev) => ({
            ...prev,
            [range]: res.items as TrackDto[],
          }));
        } else {
          setArtistsByRange((prev) => ({
            ...prev,
            [range]: res.items as ArtistDto[],
          }));
        }
      } catch {
        // Keep existing view cleanly if fetch fails
      } finally {
        if (mountedRef.current) {
          setLoadingTop(false);
        }
      }
    },
    [artistsByRange, token, tracksByRange]
  );

  const handleRangeChange = (nextRange: TimeRange) => {
    setTimeRange(nextRange);
    void fetchTopItems(topType, nextRange);
  };

  const handleTopTypeChange = (nextType: 'tracks' | 'artists') => {
    setTopType(nextType);
    void fetchTopItems(nextType, timeRange);
  };

  const activeTopTracks = tracksByRange[timeRange] ?? [];
  const activeTopArtists = artistsByRange[timeRange] ?? [];
  const showTopSection = sections.topTracks || sections.topArtists;

  const heroEyebrow = nowPlaying?.item
    ? nowPlaying.isPlaying
      ? 'NOW PLAYING'
      : 'PAUSED'
    : 'NOW PLAYING';

  return (
    <div className="min-h-screen flex flex-col bg-canvas-mist text-ink-black">
      <TopNav
        variant="public"
        wordmarkHref="/"
        rightSlot={
          <div className="flex items-center gap-2.5">
            {initialData.ownerAvatarUrl ? (
              <Image
                src={initialData.ownerAvatarUrl}
                alt={initialData.ownerDisplayName}
                width={28}
                height={28}
                className="w-[28px] h-[28px] object-cover block shrink-0"
              />
            ) : null}
            <span className="text-[13px] leading-[1.5] font-light text-ink-black">
              {initialData.ownerDisplayName}
            </span>
          </div>
        }
      />

      <main className="flex-1 flex flex-col">
        {/* Content header with headline + Spotify monochrome attribution */}
        <section className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] pt-[33px] pb-[33px] flex flex-col sm:flex-row sm:items-end justify-between gap-[15px]">
          <div className="min-w-0">
            <p className="mono-label text-graphite-ink mb-2">LISTENING CATALOGUE</p>
            <h1 className="text-[26px] sm:text-[40px] leading-[1.11] font-light text-ink-black break-words">
              {initialData.headline ?? initialData.ownerDisplayName}
            </h1>
          </div>
          <SpotifyAttribution surface="canvas" showText />
        </section>

        {/* Carbon Now-Playing Hero Band */}
        {sections.nowPlaying ? (
          <HeroBand
            eyebrow={heroEyebrow}
            item={nowPlaying?.item ?? null}
            isPlaying={Boolean(nowPlaying?.isPlaying)}
            readOnly
            emptyMessage="nothing playing right now."
          />
        ) : null}

        {/* Main catalog sections */}
        <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[66px] flex flex-col gap-[66px]">
          {/* Top Tracks & Top Artists with interactive time range */}
          {showTopSection ? (
            <section aria-label="top listening">
              <div className="flex flex-wrap items-center justify-between gap-[15px] border-b border-ink-black pb-3 mb-[22px]">
                <div className="flex items-center gap-[15px]">
                  <h2 className="text-[19px] leading-[1.15] font-light text-ink-black">
                    top listening
                  </h2>
                  {sections.topTracks && sections.topArtists ? (
                    <Segmented
                      ariaLabel="top listening category"
                      value={topType}
                      onChange={handleTopTypeChange}
                      options={[
                        { value: 'tracks', label: 'tracks' },
                        { value: 'artists', label: 'artists' },
                      ]}
                    />
                  ) : null}
                </div>

                <Segmented
                  ariaLabel="top listening time range"
                  value={timeRange}
                  onChange={handleRangeChange}
                  options={TIME_RANGE_OPTIONS}
                />
              </div>

              {topType === 'tracks' ? (
                <CatalogGrid
                  columns={3}
                  loading={loadingTop}
                  skeletonCount={6}
                  emptyMessage="no top tracks available for this range."
                >
                  {activeTopTracks.map((track, idx) => (
                    <GridCard
                      key={track.id}
                      rank={idx + 1}
                      title={track.name}
                      subtitle={getArtistNames(track.artists)}
                      imageUrl={getBestImageUrl(track.album.images, 400)}
                      spotifyUrl={track.spotifyUrl}
                    />
                  ))}
                </CatalogGrid>
              ) : (
                <CatalogGrid
                  columns={3}
                  loading={loadingTop}
                  skeletonCount={6}
                  emptyMessage="no top artists available for this range."
                >
                  {activeTopArtists.map((artist, idx) => (
                    <GridCard
                      key={artist.id}
                      rank={idx + 1}
                      title={artist.name}
                      subtitle={artist.genres.slice(0, 2).join(', ') || undefined}
                      imageUrl={getBestImageUrl(artist.images, 400)}
                      spotifyUrl={artist.spotifyUrl}
                    />
                  ))}
                </CatalogGrid>
              )}
            </section>
          ) : null}

          {/* Recently Played ruled list with day dividers */}
          {sections.recent ? (
            <section aria-label="recently played">
              <div className="flex items-baseline justify-between border-b border-ink-black pb-2 mb-[15px]">
                <h2 className="text-[19px] leading-[1.15] font-light text-ink-black">
                  recently played
                </h2>
                <span className="mono-label text-graphite-ink">
                  {initialData.recent.length} ITEMS
                </span>
              </div>
              <TrackList
                readOnly
                groupByDay
                emptyMessage="no recently played tracks."
                items={initialData.recent.map((entry, idx) => ({
                  key: `${entry.track.id}-${entry.playedAt}-${idx}`,
                  track: entry.track,
                  timestampIso: entry.playedAt,
                }))}
              />
            </section>
          ) : null}

          {/* Public Playlists grid */}
          {sections.playlists ? (
            <CatalogGrid
              title="public playlists"
              columns={3}
              emptyMessage="no public playlists shared."
            >
              {initialData.playlists.map((playlist) => (
                <GridCard
                  key={playlist.id}
                  title={playlist.name}
                  subtitle={`${playlist.totalTracks} tracks`}
                  imageUrl={getBestImageUrl(playlist.images, 400)}
                  spotifyUrl={playlist.spotifyUrl}
                />
              ))}
            </CatalogGrid>
          ) : null}
        </div>
      </main>

      <ScrollToTopButton aboveTransportBar={false} />
      <Footer withTransportBar={false} />
    </div>
  );
}

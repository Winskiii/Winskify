'use client';

import { useState } from 'react';
import { notFound } from 'next/navigation';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/lib/query/client';
import { PlayerRuntimeProvider } from '@/lib/query/usePlayerState';
import { useToast } from '@/lib/query/useToast';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Segmented } from '@/components/ui/Segmented';
import { Checkbox } from '@/components/ui/Checkbox';
import { Modal } from '@/components/ui/Modal';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { WarningNotice, WarningTriangle } from '@/components/ui/WarningTriangle';
import { SkeletonGridCard, SkeletonTrackRow } from '@/components/ui/Skeleton';
import { TopNav } from '@/components/chrome/TopNav';
import { Footer } from '@/components/chrome/Footer';
import { SpotifyAttribution, OpenInSpotifyLink } from '@/components/chrome/SpotifyAttribution';
import { ExpiryBanner } from '@/components/chrome/ExpiryBanner';
import { TransportBar } from '@/components/chrome/TransportBar';
import { HeroBand } from '@/components/catalog/HeroBand';
import { CatalogGrid } from '@/components/catalog/CatalogGrid';
import { GridCard } from '@/components/catalog/GridCard';
import { TrackList } from '@/components/catalog/TrackList';
import { ProgressLine } from '@/components/player/ProgressLine';
import { VolumeSlider } from '@/components/player/VolumeSlider';
import { ShareControls } from '@/components/menus/ShareControls';
import type {
  PlaybackStateDto,
  PublicShareConfigDto,
  TimeRange,
  TrackDto,
} from '@/lib/types/spotify-dto';

const SAMPLE_TRACKS: TrackDto[] = [
  {
    id: 'track-1',
    name: 'OP-1 Field Study No. 4',
    uri: 'spotify:track:track1',
    spotifyUrl: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
    durationMs: 231_000,
    explicit: false,
    artists: [
      {
        id: 'artist-1',
        name: 'Stockholm Industrial Ensemble',
        uri: 'spotify:artist:artist1',
        spotifyUrl: 'https://open.spotify.com/artist/0OdUWJ0sBjDrqHygGUXeCF',
      },
    ],
    album: {
      id: 'album-1',
      name: 'Studio Light Catalogue Vol. I',
      uri: 'spotify:album:album1',
      spotifyUrl: 'https://open.spotify.com/album/1DFixLWuPkv3KT3TnV35m3',
      images: [],
    },
  },
  {
    id: 'track-2',
    name: 'EP-133 K.O. II (Tape Loop)',
    uri: 'spotify:track:track2',
    spotifyUrl: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
    durationMs: 184_000,
    explicit: true,
    artists: [
      {
        id: 'artist-2',
        name: 'Carbon Mist',
        uri: 'spotify:artist:artist2',
        spotifyUrl: 'https://open.spotify.com/artist/0OdUWJ0sBjDrqHygGUXeCF',
      },
    ],
    album: {
      id: 'album-2',
      name: 'Hairline Rules',
      uri: 'spotify:album:album2',
      spotifyUrl: 'https://open.spotify.com/album/1DFixLWuPkv3KT3TnV35m3',
      images: [],
    },
  },
  {
    id: 'track-3',
    name: 'Monochrome Signal',
    uri: 'spotify:track:track3',
    spotifyUrl: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
    durationMs: 267_000,
    explicit: false,
    artists: [
      {
        id: 'artist-3',
        name: 'Graphite & Steel',
        uri: 'spotify:artist:artist3',
        spotifyUrl: 'https://open.spotify.com/artist/0OdUWJ0sBjDrqHygGUXeCF',
      },
    ],
    album: {
      id: 'album-3',
      name: 'Zero Radius',
      uri: 'spotify:album:album3',
      spotifyUrl: 'https://open.spotify.com/album/1DFixLWuPkv3KT3TnV35m3',
      images: [],
    },
  },
];

const SAMPLE_PLAYBACK: PlaybackStateDto = {
  isPlaying: false,
  timestamp: 1_700_000_000_000,
  progressMs: 72_000,
  shuffleState: true,
  repeatState: 'context',
  currentlyPlayingType: 'track',
  device: {
    id: 'dev-1',
    name: 'MacBook Studio',
    type: 'Computer',
    isActive: true,
    isRestricted: false,
    isPrivateSession: false,
    volumePercent: 68,
    supportsVolume: true,
  },
  context: {
    type: 'playlist',
    uri: 'spotify:playlist:pl1',
    spotifyUrl: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
    name: 'late drive',
  },
  item: SAMPLE_TRACKS[0] ?? null,
  itemType: 'track',
  disallows: {},
};

const SAMPLE_SHARE_CONFIG: PublicShareConfigDto = {
  enabled: true,
  shareToken: 'sample-token-0123456789',
  shareUrl: 'https://wjs.local/share/sample-token-0123456789',
  headline: 'winston — studio listening',
  showNowPlaying: true,
  showRecent: true,
  showTopTracks: true,
  showTopArtists: true,
  showPlaylists: true,
  defaultTimeRange: 'medium_term',
  updatedAt: '2026-01-15T12:00:00.000Z',
};

function KitchenSinkInner() {
  const { showToast } = useToast();
  const [range, setRange] = useState<TimeRange>('medium_term');
  const [checkedA, setCheckedA] = useState(true);
  const [checkedB, setCheckedB] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [progress, setProgress] = useState(72_000);
  const [volume, setVolume] = useState(68);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({ 'track-1': true });

  return (
    <div className="min-h-screen flex flex-col bg-canvas-mist text-ink-black">
      <TopNav variant="app" />
      <ExpiryBanner expiringSoon expiresAt="2027-01-15T00:00:00Z" />

      <main className="flex-1 flex flex-col">
        <section className="max-w-[1200px] w-full mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[33px] flex flex-col sm:flex-row sm:items-end justify-between gap-[15px]">
          <div>
            <p className="mono-label text-graphite-ink mb-2">DEV / DESIGN SYSTEM</p>
            <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">
              kitchen sink
            </h1>
          </div>
          <SpotifyAttribution surface="canvas" showText />
        </section>

        {/* Carbon Hero Band */}
        <HeroBand
          eyebrow="NOW PLAYING · MACBOOK STUDIO"
          item={SAMPLE_TRACKS[0] ?? null}
          context={SAMPLE_PLAYBACK.context}
          isPlaying={false}
          onPlay={() => showToast('play clicked')}
        />

        <div className="max-w-[1200px] w-full mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[66px] flex flex-col gap-[66px]">
          {/* Typography & Buttons */}
          <section className="flex flex-col gap-[22px]">
            <h2 className="mono-label text-ink-black border-b border-ink-black pb-2">
              01 · BUTTONS, INPUTS & CONTROLS
            </h2>

            <div className="flex flex-wrap items-center gap-[15px]">
              <Button variant="primary" onClick={() => showToast('primary action')}>
                connect spotify
              </Button>
              <Button variant="secondary" onClick={() => setModalOpen(true)}>
                open modal
              </Button>
              <Button
                variant="text"
                onClick={() =>
                  showToast({
                    message: 'removed from library',
                    action: { label: 'undo', onClick: () => showToast('restored') },
                  })
                }
              >
                trigger undo toast
              </Button>
              <Button variant="primary" disabled>
                disabled
              </Button>
              <OpenInSpotifyLink url="https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-[33px]">
              <Input
                label="search query"
                placeholder="artists, tracks, albums"
                helperText="press / anywhere to focus search."
              />
              <Input
                label="playlist name"
                defaultValue=""
                error="playlist name is required."
              />
            </div>

            <div className="flex flex-wrap items-center gap-[33px]">
              <Segmented
                ariaLabel="sample time range"
                value={range}
                onChange={setRange}
                options={[
                  { value: 'short_term', label: '4 weeks' },
                  { value: 'medium_term', label: '6 months' },
                  { value: 'long_term', label: '1 year' },
                ]}
              />
              <Checkbox
                label="legibility mode"
                description="raises weight 100 to 300"
                checked={checkedA}
                onChange={(e) => setCheckedA(e.target.checked)}
              />
              <Checkbox
                label="reduce motion"
                checked={checkedB}
                onChange={(e) => setCheckedB(e.target.checked)}
              />
            </div>
          </section>

          {/* Warning Triangles */}
          <section className="flex flex-col gap-[22px]">
            <h2 className="mono-label text-ink-black border-b border-ink-black pb-2">
              02 · AMBER WARNING STATES (SOLE CHROMATIC ELEMENT)
            </h2>
            <div className="flex flex-wrap items-center gap-[22px]">
              <WarningTriangle size="sm" />
              <WarningTriangle size="md" />
              <WarningTriangle size="lg" glyph="hand" />
            </div>
            <WarningNotice
              message="your spotify connection expired. reconnect to continue."
              actions={
                <>
                  <Button variant="text" size="sm">
                    dismiss
                  </Button>
                  <Button variant="primary" size="sm">
                    reconnect spotify
                  </Button>
                </>
              }
            />
          </section>

          {/* Sliders & Embedded Transport Bar */}
          <section className="flex flex-col gap-[22px]">
            <h2 className="mono-label text-ink-black border-b border-ink-black pb-2">
              03 · PLAYER SLIDERS & TRANSPORT BAR
            </h2>
            <div className="bg-carbon p-[22px] flex flex-col gap-[22px]" data-surface="carbon">
              <ProgressLine
                progressMs={progress}
                durationMs={231_000}
                onSeek={setProgress}
                surface="carbon"
              />
              <VolumeSlider
                volumePercent={volume}
                supportsVolume
                onChange={setVolume}
                surface="carbon"
              />
            </div>
            <TransportBar previewState={SAMPLE_PLAYBACK} previewPremium embedded />
          </section>

          {/* Catalog Grid */}
          <CatalogGrid title="04 · catalog grid" columns={3} seeAllHref="/stats">
            {SAMPLE_TRACKS.map((track, idx) => (
              <GridCard
                key={track.id}
                rank={idx + 1}
                delta={
                  idx === 0
                    ? { delta: 3, isNew: false }
                    : idx === 1
                      ? { delta: null, isNew: true }
                      : { delta: -2, isNew: false }
                }
                title={track.name}
                subtitle={track.artists[0]?.name}
                spotifyUrl={track.spotifyUrl}
                onPlay={() => showToast(`play ${track.name}`)}
              />
            ))}
          </CatalogGrid>

          {/* Ruled Track List */}
          <section className="flex flex-col gap-[15px]">
            <h2 className="mono-label text-ink-black border-b border-ink-black pb-2">
              05 · RULED TRACK LIST
            </h2>
            <TrackList
              currentTrackUri={SAMPLE_TRACKS[0]?.uri}
              items={SAMPLE_TRACKS.map((track) => ({
                track,
                timestampIso: '2026-01-15T12:00:00.000Z',
                isSaved: Boolean(savedIds[track.id]),
                onToggleSave: () =>
                  setSavedIds((prev) => ({ ...prev, [track.id]: !prev[track.id] })),
                onPlay: () => showToast(`playing ${track.name}`),
              }))}
            />
          </section>

          {/* Skeletons */}
          <section className="flex flex-col gap-[22px]">
            <h2 className="mono-label text-ink-black border-b border-ink-black pb-2">
              06 · HAIRLINE SKELETONS (OPACITY PULSE ONLY)
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-[22px]">
              <SkeletonGridCard />
              <SkeletonGridCard />
              <SkeletonGridCard />
            </div>
            <div className="border-t border-steel-gray">
              <SkeletonTrackRow />
              <SkeletonTrackRow />
            </div>
          </section>

          {/* Share Controls Preview */}
          <section className="flex flex-col gap-[22px] max-w-[720px]">
            <h2 className="mono-label text-ink-black border-b border-ink-black pb-2">
              07 · PUBLIC SHARE CONTROLS
            </h2>
            <ShareControls initialConfig={SAMPLE_SHARE_CONFIG} previewMode />
          </section>
        </div>
      </main>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="confirm action"
        subtitle="flat #ffffff surface, 1px #000000 border, zero shadow, zero blur."
        footer={
          <>
            <Button variant="text" onClick={() => setModalOpen(false)}>
              cancel
            </Button>
            <Button variant="primary" onClick={() => setModalOpen(false)}>
              confirm
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-[1.5] font-thin text-ink-black">
          focus is trapped inside this dialog and returns to the trigger button on escape or close.
        </p>
      </Modal>

      <Footer withTransportBar={false} />
    </div>
  );
}

function KitchenSinkApp() {
  const [queryClient] = useState(() => createQueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider aboveTransportBar={false}>
        <PlayerRuntimeProvider isPremium>
          <KitchenSinkInner />
        </PlayerRuntimeProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default function KitchenSinkPage() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }

  return <KitchenSinkApp />;
}

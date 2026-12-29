'use client';

import {
  useInterpolatedProgress,
  usePlayerAction,
  usePlayerDevices,
  usePlayerRuntime,
  usePlayerState,
  useSmartShuffle,
} from '@/lib/query/usePlayerState';
import { useWebPlayer } from '@/components/player/WebPlayerProvider';
import { HeroBand } from '@/components/catalog/HeroBand';
import { Controls } from '@/components/player/Controls';
import { ProgressLine } from '@/components/player/ProgressLine';
import { VolumeSlider } from '@/components/player/VolumeSlider';
import { QueuePanel } from '@/components/player/QueuePanel';
import { SpotifyAttribution } from '@/components/chrome/SpotifyAttribution';
import { Button } from '@/components/ui/Button';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Skeleton } from '@/components/ui/Skeleton';
import { WarningNotice } from '@/components/ui/WarningTriangle';
import type { PlaybackStateDto } from '@/lib/types/spotify-dto';

export interface PlayerClientProps {
  initialState: PlaybackStateDto | null;
}

function iconForDeviceType(type: string): IconName {
  const normalized = type.toLowerCase();
  if (normalized.includes('phone') || normalized.includes('mobile')) return 'device-phone';
  if (normalized.includes('computer') || normalized.includes('laptop')) return 'device-computer';
  return 'device-speaker';
}

export function PlayerClient({ initialState }: PlayerClientProps) {
  const { isPremium } = usePlayerRuntime();
  const { data: liveState } = usePlayerState();
  const state = liveState !== undefined ? liveState : initialState;

  const { mutatePlayerAction, isPending } = usePlayerAction();
  const { triggerSmartShuffle, isPending: smartShufflePending } = useSmartShuffle();
  const {
    data: devicesData,
    isLoading: devicesLoading,
    isFetching: devicesFetching,
    refetch: refetchDevices,
  } = usePlayerDevices();
  const {
    status: webStatus,
    deviceId: webDeviceId,
    errorMessage: webError,
    activateWebPlayer,
  } = useWebPlayer();

  const progressMs = useInterpolatedProgress(state);
  const item = state?.item ?? null;
  const durationMs = item?.durationMs ?? 0;
  const devices = devicesData?.devices ?? [];
  const hasWebPlayerListed = Boolean(
    webDeviceId && devices.some((d) => d.id === webDeviceId)
  );

  const heroEyebrow = item
    ? state?.isPlaying
      ? state.device?.name
        ? `NOW PLAYING · ${state.device.name.toUpperCase()}`
        : 'NOW PLAYING'
      : state?.device?.name
        ? `PAUSED · ${state.device.name.toUpperCase()}`
        : 'PAUSED'
    : 'PLAYER';

  const handlePlayPause = () => {
    if (!isPremium) return;
    mutatePlayerAction({ action: state?.isPlaying ? 'pause' : 'play' });
  };

  const handleCycleRepeat = () => {
    if (!isPremium) return;
    const current = state?.repeatState ?? 'off';
    const next: 'off' | 'context' | 'track' =
      current === 'off' ? 'context' : current === 'context' ? 'track' : 'off';
    mutatePlayerAction({ action: 'repeat', state: next });
  };

  return (
    <div className="w-full flex flex-col">
      {/* Header strip */}
      <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[22px] flex flex-wrap items-baseline justify-between gap-[15px]">
        <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">player</h1>
        <SpotifyAttribution surface="canvas" showText />
      </div>

      {/* Full-bleed Carbon HeroBand */}
      <HeroBand
        eyebrow={heroEyebrow}
        item={item}
        context={state?.context}
        isPlaying={Boolean(state?.isPlaying)}
        onPlay={isPremium && item ? handlePlayPause : undefined}
      />

      {/* Full playback control strip on Carbon */}
      <section
        aria-label="full playback controls"
        data-surface="carbon"
        className="w-full bg-carbon text-canvas-mist border-t border-canvas-mist/15 py-[22px]"
      >
        <div className="max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] flex flex-col gap-[22px]">
          {!isPremium ? (
            <WarningNotice message="playback control needs spotify premium." />
          ) : null}

          <ProgressLine
            progressMs={progressMs}
            durationMs={durationMs}
            disabled={!isPremium || Boolean(state?.disallows?.seeking) || !item}
            onSeek={(positionMs) => mutatePlayerAction({ action: 'seek', positionMs })}
            surface="carbon"
            showTimes
          />

          <div className="flex flex-wrap items-center justify-between gap-[22px]">
            <Controls
              state={state}
              isPremium={isPremium}
              onPlayPause={handlePlayPause}
              onNext={() => mutatePlayerAction({ action: 'next' })}
              onPrevious={() => mutatePlayerAction({ action: 'previous' })}
              onToggleShuffle={() =>
                mutatePlayerAction({ action: 'shuffle', state: !state?.shuffleState })
              }
              onSmartShuffle={() => triggerSmartShuffle({ mode: 'balanced' })}
              smartShufflePending={smartShufflePending}
              onCycleRepeat={handleCycleRepeat}
              surface="carbon"
            />

            <VolumeSlider
              volumePercent={state?.device?.volumePercent ?? null}
              supportsVolume={state?.device?.supportsVolume ?? false}
              disabled={!isPremium || !state?.device}
              onChange={(volumePercent) =>
                mutatePlayerAction({ action: 'volume', volumePercent })
              }
              surface="carbon"
            />
          </div>
        </div>
      </section>

      {/* Inline Devices + Queue panels */}
      <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[66px] grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-[66px]">
        {/* Inline DevicePicker panel */}
        <section aria-label="playback devices" className="flex flex-col gap-[22px]">
          <div className="flex items-center justify-between border-b border-ink-black pb-2">
            <h2 className="mono-label text-ink-black">DEVICES</h2>
            <Button
              variant="text"
              size="sm"
              disabled={devicesFetching}
              onClick={() => void refetchDevices()}
            >
              {devicesFetching ? 'refreshing' : 'refresh'}
            </Button>
          </div>

          {webError ? <WarningNotice message={webError} /> : null}

          {isPremium && !hasWebPlayerListed ? (
            <div className="flex flex-col gap-2">
              <p className="mono-label text-graphite-ink">BROWSER</p>
              <button
                type="button"
                disabled={webStatus === 'loading'}
                onClick={activateWebPlayer}
                className="w-full flex items-center justify-between gap-[15px] py-2.5 px-3 rounded-[8px] border border-ink-black text-left hover:bg-surface-white cursor-pointer disabled:opacity-50 transition-colors"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon name="device-computer" size={18} />
                  <span className="flex flex-col min-w-0">
                    <span className="text-[13px] leading-[1.5] font-light text-ink-black">
                      this browser (Winskify Web Player)
                    </span>
                    <span className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
                      {webStatus === 'loading'
                        ? 'auto-connecting web playback sdk…'
                        : webStatus === 'ready'
                          ? 'auto-connected — click to switch here'
                          : 'spotify web playback sdk'}
                    </span>
                  </span>
                </span>
                <span className="mono-label text-ink-black shrink-0">
                  {webStatus === 'ready' ? 'READY' : webStatus === 'loading' ? 'CONNECTING' : 'CONNECT'}
                </span>
              </button>
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <p className="mono-label text-graphite-ink">SPOTIFY CONNECT</p>
            {devicesLoading ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-[44px] w-full" />
                <Skeleton className="h-[44px] w-full" />
              </div>
            ) : devices.length === 0 ? (
              <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink border-t border-steel-gray pt-3">
                no active spotify connect devices detected.
              </p>
            ) : (
              <ul className="border-t border-steel-gray divide-y divide-steel-gray">
                {devices.map((device, idx) => {
                  const disabled =
                    !isPremium || device.isRestricted || !device.id || isPending;
                  return (
                    <li key={device.id ?? `${device.name}-${idx}`}>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          if (device.id) {
                            mutatePlayerAction({
                              action: 'transfer',
                              deviceId: device.id,
                              play: true,
                            });
                          }
                        }}
                        className={[
                          'w-full flex items-center justify-between gap-[15px] py-2.5 px-2 text-left',
                          device.isActive ? 'border-l-2 border-ink-black bg-surface-white' : '',
                          disabled
                            ? 'opacity-50 cursor-not-allowed'
                            : 'hover:bg-surface-white cursor-pointer',
                        ].join(' ')}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Icon name={iconForDeviceType(device.type)} size={18} />
                          <span className="flex flex-col min-w-0">
                            <span className="text-[13px] leading-[1.5] font-light text-ink-black truncate">
                              {device.name}
                            </span>
                            <span className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
                              {device.type.toLowerCase()}
                              {device.volumePercent !== null
                                ? ` · ${device.volumePercent}%`
                                : ''}
                            </span>
                          </span>
                        </span>
                        {device.isActive ? (
                          <span className="mono-label text-ink-black shrink-0">ACTIVE</span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Inline QueuePanel */}
        <QueuePanel enabled />
      </div>
    </div>
  );
}

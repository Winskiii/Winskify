'use client';

import {
  usePlayerAction,
  usePlayerDevices,
  usePlayerRuntime,
} from '@/lib/query/usePlayerState';
import { useWebPlayer } from '@/components/player/WebPlayerProvider';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Skeleton } from '@/components/ui/Skeleton';
import { WarningNotice } from '@/components/ui/WarningTriangle';

function iconForDeviceType(type: string): IconName {
  const normalized = type.toLowerCase();
  if (normalized.includes('phone') || normalized.includes('mobile')) return 'device-phone';
  if (normalized.includes('computer') || normalized.includes('laptop')) return 'device-computer';
  return 'device-speaker';
}

export interface DevicePickerProps {
  open?: boolean;
  onClose?: () => void;
}

/**
 * Device selector modal listing Spotify Connect devices plus the lazy-loaded
 * "this browser (wjs web player)" option (Premium only).
 */
export function DevicePicker({ open: openProp, onClose: onCloseProp }: DevicePickerProps) {
  const { isDevicePickerOpen, setDevicePickerOpen, isPremium } = usePlayerRuntime();
  const open = openProp ?? isDevicePickerOpen;
  const onClose = onCloseProp ?? (() => setDevicePickerOpen(false));

  const { data, isLoading, isFetching, refetch } = usePlayerDevices({ enabled: open });
  const { mutatePlayerAction, isPending } = usePlayerAction();
  const { status: webStatus, deviceId: webDeviceId, errorMessage, activateWebPlayer } =
    useWebPlayer();

  const devices = data?.devices ?? [];
  const hasWebPlayerListed = Boolean(
    webDeviceId && devices.some((device) => device.id === webDeviceId)
  );

  const handleSelectConnectDevice = (deviceId: string | null) => {
    if (!deviceId || !isPremium) return;
    mutatePlayerAction(
      { action: 'transfer', deviceId, play: true },
      {
        onSuccess: () => onClose(),
      }
    );
  };

  const handleActivateBrowser = () => {
    // Runs synchronously inside the click gesture so player.activateElement() succeeds
    activateWebPlayer();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="devices"
      subtitle="choose where audio plays."
      maxWidthClassName="max-w-[460px]"
      footer={
        <Button variant="secondary" size="sm" onClick={() => void refetch()} disabled={isFetching}>
          <Icon name="refresh" size={14} />
          <span>{isFetching ? 'refreshing' : 'refresh'}</span>
        </Button>
      }
    >
      <div className="flex flex-col gap-[15px]">
        {!isPremium ? (
          <WarningNotice message="playback control needs spotify premium." />
        ) : null}

        {errorMessage ? <WarningNotice message={errorMessage} /> : null}

        {isPremium && !hasWebPlayerListed ? (
          <div className="border-b border-steel-gray pb-[15px]">
            <p className="mono-label text-graphite-ink mb-2">BROWSER</p>
            <button
              type="button"
              disabled={webStatus === 'loading'}
              onClick={handleActivateBrowser}
              className="w-full flex items-center justify-between gap-[15px] py-2.5 px-3 rounded-[8px] border border-ink-black text-left hover:bg-canvas-mist cursor-pointer disabled:opacity-50 transition-colors"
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
                        ? 'auto-connected — click to switch playback here'
                        : 'plays directly in this browser'}
                  </span>
                </span>
              </span>
              <span className="mono-label text-ink-black shrink-0">
                {webStatus === 'ready' ? 'READY' : webStatus === 'loading' ? 'CONNECTING' : 'CONNECT'}
              </span>
            </button>
          </div>
        ) : null}

        <div>
          <p className="mono-label text-graphite-ink mb-2">SPOTIFY CONNECT</p>
          {isLoading ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-[44px] w-full" />
              <Skeleton className="h-[44px] w-full" />
            </div>
          ) : devices.length === 0 ? (
            <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink py-3 border-t border-steel-gray">
              no spotify connect devices found. open spotify on a phone, computer, or speaker, or
              use this browser above.
            </p>
          ) : (
            <ul className="border-t border-steel-gray divide-y divide-steel-gray">
              {devices.map((device, index) => {
                const disabled = !isPremium || device.isRestricted || !device.id || isPending;
                return (
                  <li key={device.id ?? `${device.name}-${index}`}>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleSelectConnectDevice(device.id)}
                      className={[
                        'w-full flex items-center justify-between gap-[15px] py-2.5 px-2 text-left transition-opacity duration-[120ms] ease-linear',
                        device.isActive ? 'border-l-2 border-ink-black bg-canvas-mist' : '',
                        disabled
                          ? 'opacity-50 cursor-not-allowed'
                          : 'hover:bg-canvas-mist cursor-pointer',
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
                            {device.isRestricted ? ' · restricted' : ''}
                            {device.volumePercent !== null ? ` · ${device.volumePercent}%` : ''}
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
      </div>
    </Modal>
  );
}

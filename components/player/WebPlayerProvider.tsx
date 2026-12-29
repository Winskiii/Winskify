'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch, humanizeApiError } from '@/lib/query/api';
import { queryKeys } from '@/lib/query/keys';
import { usePlayerRuntime } from '@/lib/query/usePlayerState';
import { useToast } from '@/lib/query/useToast';
import type { PlaybackStateDto, TrackDto } from '@/lib/types/spotify-dto';

interface SpotifySdkTrack {
  id: string | null;
  uri: string;
  name: string;
  duration_ms: number;
  artists: Array<{ name: string; uri: string }>;
  album: {
    uri: string;
    name: string;
    images: Array<{ url: string; width?: number; height?: number }>;
  };
}

interface SpotifySdkPlaybackState {
  paused: boolean;
  position: number;
  duration: number;
  shuffle: boolean;
  repeat_mode: 0 | 1 | 2;
  context: {
    uri: string | null;
    metadata?: { context_description?: string };
  };
  disallows?: {
    pausing?: boolean;
    resuming?: boolean;
    seeking?: boolean;
    skipping_next?: boolean;
    skipping_prev?: boolean;
  };
  track_window?: {
    current_track?: SpotifySdkTrack | null;
  };
}

interface SpotifySdkPlayer {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  activateElement?: () => Promise<void> | void;
  getVolume?: () => Promise<number>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  nextTrack: () => Promise<void>;
  previousTrack: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
  addListener: (event: string, cb: (payload: unknown) => void) => boolean;
}

interface SpotifySdkNamespace {
  Player: new (options: {
    name: string;
    getOAuthToken: (cb: (token: string) => void) => void;
    volume?: number;
  }) => SpotifySdkPlayer;
}

declare global {
  interface Window {
    Spotify?: SpotifySdkNamespace;
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

export type WebPlayerStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface WebPlayerContextValue {
  status: WebPlayerStatus;
  deviceId: string | null;
  errorMessage: string | null;
  activateWebPlayer: () => void;
  disconnectWebPlayer: () => void;
}

const WebPlayerContext = createContext<WebPlayerContextValue>({
  status: 'idle',
  deviceId: null,
  errorMessage: null,
  activateWebPlayer: () => undefined,
  disconnectWebPlayer: () => undefined,
});

export function useWebPlayer(): WebPlayerContextValue {
  return useContext(WebPlayerContext);
}

const SDK_SCRIPT_SRC = 'https://sdk.scdn.co/spotify-player.js';

function mapSdkStateToPlaybackDto(
  sdkState: SpotifySdkPlaybackState,
  deviceId: string,
  volumePercent: number
): PlaybackStateDto {
  const current = sdkState.track_window?.current_track ?? null;
  const trackId = current?.id ?? current?.uri.split(':').pop() ?? 'sdk-track';
  const albumId = current?.album.uri.split(':').pop() ?? 'sdk-album';

  const mappedTrack: TrackDto | null = current
    ? {
        id: trackId,
        name: current.name,
        uri: current.uri,
        spotifyUrl: `https://open.spotify.com/track/${trackId}`,
        durationMs: sdkState.duration || current.duration_ms,
        explicit: false,
        artists: current.artists.map((artist) => {
          const aid = artist.uri.split(':').pop() ?? 'artist';
          return {
            id: aid,
            name: artist.name,
            uri: artist.uri,
            spotifyUrl: `https://open.spotify.com/artist/${aid}`,
          };
        }),
        album: {
          id: albumId,
          name: current.album.name,
          uri: current.album.uri,
          spotifyUrl: `https://open.spotify.com/album/${albumId}`,
          images: current.album.images.map((img) => ({
            url: img.url,
            width: img.width ?? null,
            height: img.height ?? null,
          })),
        },
      }
    : null;

  const repeatState: 'off' | 'context' | 'track' =
    sdkState.repeat_mode === 2 ? 'track' : sdkState.repeat_mode === 1 ? 'context' : 'off';

  return {
    isPlaying: !sdkState.paused,
    timestamp: Date.now(),
    progressMs: sdkState.position,
    shuffleState: sdkState.shuffle,
    repeatState,
    currentlyPlayingType: mappedTrack ? 'track' : 'unknown',
    device: {
      id: deviceId,
      name: 'Winskify Web Player',
      type: 'Computer',
      isActive: true,
      isRestricted: false,
      isPrivateSession: false,
      volumePercent,
      supportsVolume: true,
    },
    context: sdkState.context?.uri
      ? {
          type: sdkState.context.uri.split(':')[1] ?? 'context',
          uri: sdkState.context.uri,
          spotifyUrl: null,
          name: sdkState.context.metadata?.context_description ?? null,
        }
      : null,
    item: mappedTrack,
    itemType: mappedTrack ? 'track' : null,
    disallows: {
      pausing: sdkState.disallows?.pausing,
      resuming: sdkState.disallows?.resuming,
      seeking: sdkState.disallows?.seeking,
      skippingNext: sdkState.disallows?.skipping_next,
      skippingPrev: sdkState.disallows?.skipping_prev,
    },
  };
}

export interface WebPlayerProviderProps {
  children: ReactNode;
  nonce?: string;
}

/**
 * Lazy-loads the Spotify Web Playback SDK strictly on user click inside DevicePicker.
 * Keeps the SDK access token strictly in closure memory (never localStorage/sessionStorage).
 */
export function WebPlayerProvider({ children, nonce }: WebPlayerProviderProps) {
  const { isPremium, markNonPremium, setSdkState, registerSdkController } = usePlayerRuntime();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [status, setStatus] = useState<WebPlayerStatus>('idle');
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const playerRef = useRef<SpotifySdkPlayer | null>(null);
  const deviceIdRef = useRef<string | null>(null);
  const authRetriedRef = useRef(false);
  const mountedRef = useRef(true);

  const disconnectWebPlayer = useCallback(() => {
    if (playerRef.current) {
      try {
        playerRef.current.disconnect();
      } catch {
        // ignore SDK teardown errors
      }
      playerRef.current = null;
    }
    deviceIdRef.current = null;
    setDeviceId(null);
    setStatus('idle');
    registerSdkController(null);
    setSdkState(false, null);
  }, [registerSdkController, setSdkState]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (playerRef.current) {
        try {
          playerRef.current.disconnect();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }
      registerSdkController(null);
      setSdkState(false, null);
    };
  }, [registerSdkController, setSdkState]);

  const initializePlayer = useCallback(() => {
    if (typeof window === 'undefined' || !window.Spotify) return;

    // Closure-scoped memory-only token cache (NEVER persisted to storage)
    let memoryToken: string | null = null;
    let memoryTokenExpiresAt = 0;

    const fetchSdkToken = async (forceRefresh = false): Promise<string> => {
      if (!forceRefresh && memoryToken && Date.now() < memoryTokenExpiresAt - 30_000) {
        return memoryToken;
      }
      const res = await apiFetch<{ accessToken: string; expiresAt: string }>(
        '/api/player/sdk-token'
      );
      memoryToken = res.accessToken;
      const parsedExp = Date.parse(res.expiresAt);
      memoryTokenExpiresAt = Number.isNaN(parsedExp) ? Date.now() + 300_000 : parsedExp;
      return memoryToken;
    };

    const player = new window.Spotify.Player({
      name: 'Winskify Web Player',
      volume: 0.5,
      getOAuthToken: (cb) => {
        void fetchSdkToken(authRetriedRef.current)
          .then((token) => cb(token))
          .catch(() => {
            if (mountedRef.current) {
              setStatus('error');
              setErrorMessage('could not authorize web player.');
            }
          });
      },
    });

    // Must be called inside or synchronously chained from the user gesture when supported
    try {
      void player.activateElement?.();
    } catch {
      // ignore if browser blocks prior to ready
    }

    player.addListener('ready', (payload) => {
      const id =
        typeof payload === 'object' &&
        payload !== null &&
        'device_id' in payload &&
        typeof (payload as { device_id: unknown }).device_id === 'string'
          ? (payload as { device_id: string }).device_id
          : null;
      if (!id || !mountedRef.current) return;

      authRetriedRef.current = false;
      deviceIdRef.current = id;
      setDeviceId(id);
      setStatus('ready');
      setErrorMessage(null);
      registerSdkController({
        pause: () => player.pause(),
        resume: () => player.resume(),
        nextTrack: () => player.nextTrack(),
        previousTrack: () => player.previousTrack(),
        seek: (positionMs) => player.seek(positionMs),
        setVolume: (volume) => player.setVolume(volume),
      });
      setSdkState(true, id);

      void apiFetch('/api/player/action', {
        method: 'POST',
        body: JSON.stringify({ action: 'transfer', deviceId: id, play: true }),
      })
        .then(() => {
          void queryClient.invalidateQueries({ queryKey: queryKeys.player.devices() });
          showToast('switched to Winskify Web Player');
        })
        .catch(() => {
          showToast('web player ready — select play to start');
        });
    });

    player.addListener('not_ready', () => {
      if (!mountedRef.current) return;
      registerSdkController(null);
      setSdkState(false, null);
    });

    player.addListener('player_state_changed', (payload) => {
      if (!mountedRef.current || !deviceIdRef.current) return;
      if (!payload || typeof payload !== 'object') {
        // Playback transferred away from this browser
        setSdkState(false, deviceIdRef.current);
        void queryClient.invalidateQueries({ queryKey: queryKeys.player.state() });
        return;
      }

      const sdkState = payload as SpotifySdkPlaybackState;
      setSdkState(true, deviceIdRef.current);

      const applyState = (volPct: number) => {
        if (!mountedRef.current || !deviceIdRef.current) return;
        const dto = mapSdkStateToPlaybackDto(sdkState, deviceIdRef.current, volPct);
        queryClient.setQueryData(queryKeys.player.state(), dto);
      };

      if (player.getVolume) {
        void player
          .getVolume()
          .then((vol) => applyState(Math.round(vol * 100)))
          .catch(() => applyState(50));
      } else {
        applyState(50);
      }
    });

    player.addListener('initialization_error', () => {
      if (!mountedRef.current) return;
      setStatus('error');
      setErrorMessage('this browser does not support spotify web playback.');
      setSdkState(false, null);
      showToast({
        message: 'this browser does not support spotify web playback.',
        variant: 'warning',
      });
    });

    player.addListener('authentication_error', () => {
      if (!mountedRef.current) return;
      if (!authRetriedRef.current) {
        authRetriedRef.current = true;
        memoryToken = null;
        memoryTokenExpiresAt = 0;
        void player.connect();
        return;
      }
      setStatus('error');
      setErrorMessage('web player authentication failed.');
      setSdkState(false, null);
      showToast({
        message: 'web player authentication failed. reconnect spotify.',
        variant: 'warning',
      });
    });

    player.addListener('account_error', () => {
      if (!mountedRef.current) return;
      markNonPremium();
      setStatus('error');
      setErrorMessage('playback control needs spotify premium.');
      setSdkState(false, null);
      showToast({
        message: 'playback control needs spotify premium.',
        variant: 'warning',
      });
    });

    player.addListener('playback_error', () => {
      if (!mountedRef.current) return;
      showToast({
        message: 'web playback failed. try another device.',
        variant: 'warning',
      });
    });

    playerRef.current = player;
    void player.connect();
  }, [markNonPremium, queryClient, registerSdkController, setSdkState, showToast]);

  const activateWebPlayer = useCallback(() => {
    if (!isPremium) {
      showToast({
        message: 'playback control needs spotify premium.',
        variant: 'warning',
      });
      return;
    }

    // If player already exists, call activateElement inside this click gesture & transfer
    if (playerRef.current && deviceIdRef.current) {
      try {
        void playerRef.current.activateElement?.();
      } catch {
        // ignore
      }
      void apiFetch('/api/player/action', {
        method: 'POST',
        body: JSON.stringify({
          action: 'transfer',
          deviceId: deviceIdRef.current,
          play: true,
        }),
      })
        .then(() => {
          setSdkState(true, deviceIdRef.current);
          showToast('switched to Winskify Web Player');
        })
        .catch((err) => {
          showToast({ message: humanizeApiError(err), variant: 'warning' });
        });
      return;
    }

    setStatus('loading');
    setErrorMessage(null);

    if (typeof window === 'undefined') return;

    if (window.Spotify) {
      initializePlayer();
      return;
    }

    window.onSpotifyWebPlaybackSDKReady = () => {
      initializePlayer();
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${SDK_SCRIPT_SRC}"]`
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = SDK_SCRIPT_SRC;
      script.async = true;
      if (nonce) {
        script.nonce = nonce;
      }
      script.onerror = () => {
        if (mountedRef.current) {
          setStatus('error');
          setErrorMessage('could not load spotify web playback sdk.');
          showToast({
            message: 'could not load spotify web playback sdk.',
            variant: 'warning',
          });
        }
      };
      document.head.appendChild(script);
    }
  }, [initializePlayer, isPremium, nonce, setSdkState, showToast]);

  const value = useMemo<WebPlayerContextValue>(
    () => ({
      status,
      deviceId,
      errorMessage,
      activateWebPlayer,
      disconnectWebPlayer,
    }),
    [status, deviceId, errorMessage, activateWebPlayer, disconnectWebPlayer]
  );

  return <WebPlayerContext.Provider value={value}>{children}</WebPlayerContext.Provider>;
}

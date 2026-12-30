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
import {
  createInitialWatchdogSnapshot,
  evaluatePlaybackStall,
  type PlaybackHealthStatus,
  type WatchdogSnapshot,
} from '@/lib/query/playback-watchdog';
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
    toggling_shuffle?: boolean;
    toggling_repeat_context?: boolean;
    toggling_repeat_track?: boolean;
  };
  track_window?: {
    current_track?: SpotifySdkTrack | null;
  };
}

interface SpotifySdkPlayer {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  activateElement?: () => Promise<void> | void;
  getCurrentState?: () => Promise<SpotifySdkPlaybackState | null>;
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
  ensureWebPlayerReady: () => Promise<string | null>;
  disconnectWebPlayer: () => void;
}

const WebPlayerContext = createContext<WebPlayerContextValue>({
  status: 'idle',
  deviceId: null,
  errorMessage: null,
  activateWebPlayer: () => undefined,
  ensureWebPlayerReady: async () => null,
  disconnectWebPlayer: () => undefined,
});

export function useWebPlayer(): WebPlayerContextValue {
  return useContext(WebPlayerContext);
}

const SDK_SCRIPT_SRC = 'https://sdk.scdn.co/spotify-player.js';
const READY_WAIT_TIMEOUT_MS = 9_000;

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
      togglingShuffle: sdkState.disallows?.toggling_shuffle,
      togglingRepeatContext: sdkState.disallows?.toggling_repeat_context,
      togglingRepeatTrack: sdkState.disallows?.toggling_repeat_track,
    },
  };
}

export interface WebPlayerProviderProps {
  children: ReactNode;
  nonce?: string;
}

/**
 * Auto-connects the Spotify Web Playback SDK on page load/reload and unlocks the browser
 * audio element automatically on the first user click/keydown anywhere in the app.
 * Keeps the SDK access token strictly in closure memory (never localStorage/sessionStorage).
 */
export function WebPlayerProvider({ children, nonce }: WebPlayerProviderProps) {
  const {
    isPremium,
    markNonPremium,
    setSdkState,
    registerSdkController,
    registerSdkLifecycle,
    setPlaybackHealth,
  } = usePlayerRuntime();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [status, setStatus] = useState<WebPlayerStatus>('idle');
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const playerRef = useRef<SpotifySdkPlayer | null>(null);
  const deviceIdRef = useRef<string | null>(null);
  const connectingRef = useRef(false);
  const explicitTransferPlayRef = useRef(false);
  const elementActivatedRef = useRef(false);
  const authRetriedRef = useRef(false);
  const mountedRef = useRef(true);
  const readyWaitersRef = useRef<Array<(id: string | null) => void>>([]);
  const watchdogRef = useRef<WatchdogSnapshot>(createInitialWatchdogSnapshot());
  const autoPausedByLagRef = useRef(false);
  const lastActiveTrackRef = useRef<{ uri: string; wasNearEnd: boolean; repeatTrack: boolean } | null>(
    null
  );
  const repeatReplayGuardUntilRef = useRef<number>(0);

  const forceLocalAutoPause = useCallback(
    (
      healthStatus: Exclude<PlaybackHealthStatus, 'ok'>,
      message: string,
      toastMessage?: string
    ) => {
      autoPausedByLagRef.current = true;
      if (playerRef.current) {
        void playerRef.current.pause().catch(() => undefined);
      }
      queryClient.setQueryData<PlaybackStateDto | null>(queryKeys.player.state(), (prev) =>
        prev
          ? {
              ...prev,
              isPlaying: false,
              timestamp: Date.now(),
              disallows: { ...prev.disallows, pausing: false, resuming: false },
            }
          : prev
      );
      setPlaybackHealth({ status: healthStatus, message, updatedAt: Date.now() });
      if (toastMessage) {
        showToast({ message: toastMessage, variant: 'warning' });
      }
    },
    [queryClient, setPlaybackHealth, showToast]
  );

  const flushReadyWaiters = useCallback((resolvedId: string | null) => {
    const waiters = readyWaitersRef.current.splice(0, readyWaitersRef.current.length);
    for (const resolve of waiters) {
      resolve(resolvedId);
    }
  }, []);

  const activateElementSafe = useCallback(() => {
    if (!playerRef.current) return;
    try {
      void playerRef.current.activateElement?.();
      elementActivatedRef.current = true;
    } catch {
      // ignore if browser blocks prior to gesture
    }
  }, []);

  const disconnectWebPlayer = useCallback(() => {
    if (playerRef.current) {
      try {
        playerRef.current.disconnect();
      } catch {
        // ignore SDK teardown errors
      }
      playerRef.current = null;
    }
    connectingRef.current = false;
    elementActivatedRef.current = false;
    deviceIdRef.current = null;
    setDeviceId(null);
    setStatus('idle');
    flushReadyWaiters(null);
    registerSdkController(null);
    setSdkState(false, null);
  }, [flushReadyWaiters, registerSdkController, setSdkState]);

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
      connectingRef.current = false;
      flushReadyWaiters(null);
      registerSdkController(null);
      registerSdkLifecycle(null);
      setSdkState(false, null);
    };
  }, [flushReadyWaiters, registerSdkController, registerSdkLifecycle, setSdkState]);

  const initializePlayer = useCallback(() => {
    if (typeof window === 'undefined' || !window.Spotify) return;
    if (playerRef.current) return;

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
      volume: 0.7,
      getOAuthToken: (cb) => {
        void fetchSdkToken(authRetriedRef.current)
          .then((token) => cb(token))
          .catch(() => {
            if (mountedRef.current) {
              connectingRef.current = false;
              setStatus('error');
              setErrorMessage('could not authorize web player.');
              flushReadyWaiters(null);
            }
          });
      },
    });

    try {
      void player.activateElement?.();
    } catch {
      // will re-activate on first user click/keydown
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

      connectingRef.current = false;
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

      const currentPlayback = queryClient.getQueryData<PlaybackStateDto | null>(
        queryKeys.player.state()
      );
      const shouldStartPlaying = explicitTransferPlayRef.current;
      explicitTransferPlayRef.current = false;

      // Keep SDK deviceId registered immediately; mark active when nothing else is playing
      const otherDevicePlaying = Boolean(
        currentPlayback?.isPlaying &&
          currentPlayback.device?.id &&
          currentPlayback.device.id !== id
      );
      setSdkState(shouldStartPlaying || !otherDevicePlaying, id);
      flushReadyWaiters(id);

      // Silently register as the active Spotify Connect device when no other device is playing
      if (shouldStartPlaying || !otherDevicePlaying) {
        void apiFetch('/api/player/action', {
          method: 'POST',
          body: JSON.stringify({
            action: 'transfer',
            deviceId: id,
            play: shouldStartPlaying,
          }),
        })
          .then(() => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.player.devices() });
            if (shouldStartPlaying) {
              showToast('switched to Winskify Web Player');
            }
          })
          .catch(() => {
            // Silent background transfer may return 204/404 if nothing is queued yet — harmless
          });
      }
    });

    player.addListener('not_ready', () => {
      if (!mountedRef.current) return;
      const current = queryClient.getQueryData<PlaybackStateDto | null>(queryKeys.player.state());
      if (current?.isPlaying) {
        forceLocalAutoPause(
          'lagged',
          'audio connection dropped — auto-paused (click play to reconnect)',
          'connection interrupted — playback auto-paused'
        );
      }
      connectingRef.current = false;
      deviceIdRef.current = null;
      setDeviceId(null);
      setStatus('idle');
      registerSdkController(null);
      setSdkState(false, null);
    });

    player.addListener('player_state_changed', (payload) => {
      if (!mountedRef.current || !deviceIdRef.current) return;
      if (!payload || typeof payload !== 'object') {
        // Playback transferred away from this browser (keep deviceId ready for auto-reconnect)
        setSdkState(false, deviceIdRef.current);
        void queryClient.invalidateQueries({ queryKey: queryKeys.player.state() });
        return;
      }

      const sdkState = payload as SpotifySdkPlaybackState;
      setSdkState(true, deviceIdRef.current);

      // Guaranteed Repeat-One safeguard for single-URI searched tracks:
      // Spotify Web Playback SDK sometimes finishes a single-URI track at paused=true, position=0
      // even when repeat_mode === 2 (track). Automatically replay from 0:00 without user input.
      const currentTrackUri = sdkState.track_window?.current_track?.uri ?? null;
      const trackDuration = sdkState.duration || sdkState.track_window?.current_track?.duration_ms || 0;
      const isRepeatTrack = sdkState.repeat_mode === 2;
      const prevTrackInfo = lastActiveTrackRef.current;

      if (
        sdkState.paused &&
        sdkState.position === 0 &&
        currentTrackUri &&
        isRepeatTrack &&
        !autoPausedByLagRef.current &&
        prevTrackInfo?.uri === currentTrackUri &&
        prevTrackInfo.wasNearEnd &&
        Date.now() > repeatReplayGuardUntilRef.current
      ) {
        repeatReplayGuardUntilRef.current = Date.now() + 2_000;
        void player
          .seek(0)
          .then(() => player.resume())
          .catch(() => undefined);
      }

      if (currentTrackUri) {
        lastActiveTrackRef.current = {
          uri: currentTrackUri,
          wasNearEnd:
            !sdkState.paused &&
            trackDuration > 4_000 &&
            sdkState.position >= trackDuration - 4_000,
          repeatTrack: isRepeatTrack,
        };
      }

      const applyState = (volPct: number) => {
        if (!mountedRef.current || !deviceIdRef.current) return;
        const dto = mapSdkStateToPlaybackDto(sdkState, deviceIdRef.current, volPct);
        queryClient.setQueryData(queryKeys.player.state(), dto);
      };

      if (player.getVolume) {
        void player
          .getVolume()
          .then((vol) => applyState(Math.round(vol * 100)))
          .catch(() => applyState(70));
      } else {
        applyState(70);
      }
    });

    player.addListener('initialization_error', () => {
      if (!mountedRef.current) return;
      connectingRef.current = false;
      playerRef.current = null;
      setStatus('error');
      setErrorMessage('this browser does not support spotify web playback.');
      setSdkState(false, null);
      flushReadyWaiters(null);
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
      connectingRef.current = false;
      setStatus('error');
      setErrorMessage('web player authentication failed.');
      setSdkState(false, null);
      flushReadyWaiters(null);
    });

    player.addListener('account_error', () => {
      if (!mountedRef.current) return;
      connectingRef.current = false;
      markNonPremium();
      setStatus('error');
      setErrorMessage('playback control needs spotify premium.');
      setSdkState(false, null);
      flushReadyWaiters(null);
    });

    player.addListener('playback_error', () => {
      if (!mountedRef.current) return;
      const current = queryClient.getQueryData<PlaybackStateDto | null>(queryKeys.player.state());
      if (current?.isPlaying) {
        forceLocalAutoPause(
          'lagged',
          'audio stream stalled — auto-paused (click play to resume)',
          'audio stream stalled — playback paused automatically'
        );
      }
    });

    playerRef.current = player;
    void player.connect();
  }, [
    flushReadyWaiters,
    forceLocalAutoPause,
    markNonPremium,
    queryClient,
    registerSdkController,
    setSdkState,
    showToast,
  ]);

  const startSdkConnection = useCallback(() => {
    if (!isPremium || typeof window === 'undefined') return;
    if (deviceIdRef.current && playerRef.current) return;
    if (connectingRef.current) return;

    connectingRef.current = true;
    setStatus('loading');
    setErrorMessage(null);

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
          connectingRef.current = false;
          setStatus('error');
          setErrorMessage('could not load spotify web playback sdk.');
          flushReadyWaiters(null);
        }
      };
      document.head.appendChild(script);
    }
  }, [flushReadyWaiters, initializePlayer, isPremium, nonce]);

  const ensureWebPlayerReady = useCallback(async (): Promise<string | null> => {
    if (!isPremium || typeof window === 'undefined') return null;
    if (deviceIdRef.current && playerRef.current) {
      activateElementSafe();
      return deviceIdRef.current;
    }

    return new Promise<string | null>((resolve) => {
      let settled = false;
      const done = (id: string | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(id);
      };

      const timer = window.setTimeout(() => done(deviceIdRef.current), READY_WAIT_TIMEOUT_MS);
      readyWaitersRef.current.push(done);
      startSdkConnection();
    });
  }, [activateElementSafe, isPremium, startSdkConnection]);

  const activateWebPlayer = useCallback(() => {
    if (!isPremium) {
      showToast({
        message: 'playback control needs spotify premium.',
        variant: 'warning',
      });
      return;
    }

    if (playerRef.current && deviceIdRef.current) {
      activateElementSafe();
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

    explicitTransferPlayRef.current = true;
    startSdkConnection();
  }, [activateElementSafe, isPremium, setSdkState, showToast, startSdkConnection]);

  // Register lifecycle actions for usePlayerAction auto-recovery
  useEffect(() => {
    registerSdkLifecycle({
      ensureReady: ensureWebPlayerReady,
      activateElement: activateElementSafe,
    });
    return () => registerSdkLifecycle(null);
  }, [activateElementSafe, ensureWebPlayerReady, registerSdkLifecycle]);

  // Auto-connect Web Playback SDK immediately on mount / page reload for Premium users
  useEffect(() => {
    if (!isPremium || typeof window === 'undefined') return;
    startSdkConnection();
  }, [isPremium, startSdkConnection]);

  // Unlock browser audio element & retry connection automatically on ANY click or keydown
  useEffect(() => {
    if (!isPremium || typeof window === 'undefined') return;

    const handleUserGesture = () => {
      if (playerRef.current && !elementActivatedRef.current) {
        activateElementSafe();
      }
      if (!deviceIdRef.current && !connectingRef.current) {
        startSdkConnection();
      }
    };

    window.addEventListener('pointerdown', handleUserGesture, { capture: true, passive: true });
    window.addEventListener('keydown', handleUserGesture, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUserGesture, { capture: true });
      window.removeEventListener('keydown', handleUserGesture, { capture: true });
    };
  }, [activateElementSafe, isPremium, startSdkConnection]);

  // Auto-pause immediately when browser goes offline; recover smoothly when back online
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOffline = () => {
      const current = queryClient.getQueryData<PlaybackStateDto | null>(queryKeys.player.state());
      if (current?.isPlaying) {
        forceLocalAutoPause(
          'offline',
          'network connection lost — playback auto-paused',
          'connection lost — playback paused automatically'
        );
      } else {
        setPlaybackHealth({
          status: 'offline',
          message: 'network connection lost — waiting to reconnect',
          updatedAt: Date.now(),
        });
      }
    };

    const handleOnline = () => {
      const wasAutoPaused = autoPausedByLagRef.current;
      autoPausedByLagRef.current = false;
      watchdogRef.current = createInitialWatchdogSnapshot();
      setPlaybackHealth({ status: 'ok', message: null, updatedAt: Date.now() });
      if (isPremium && !deviceIdRef.current && !connectingRef.current) {
        startSdkConnection();
      }
      if (wasAutoPaused) {
        showToast('back online — click play to resume');
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [forceLocalAutoPause, isPremium, queryClient, setPlaybackHealth, showToast, startSdkConnection]);

  // Real-time audio stall watchdog: detects silent network lag every 2.5s and auto-pauses
  useEffect(() => {
    if (typeof window === 'undefined' || status !== 'ready') return;

    const intervalId = window.setInterval(() => {
      const player = playerRef.current;
      if (!player?.getCurrentState) return;

      void player
        .getCurrentState()
        .then((sdkState) => {
          if (!mountedRef.current || !sdkState) return;
          const trackUri = sdkState.track_window?.current_track?.uri ?? null;
          const evaluation = evaluatePlaybackStall(watchdogRef.current, {
            isPlaying: !sdkState.paused,
            trackUri,
            positionMs: sdkState.position,
            nowMs: Date.now(),
            isOnline: window.navigator.onLine,
          });
          watchdogRef.current = evaluation.nextSnapshot;

          if (evaluation.shouldAutoPause) {
            const isOffline = evaluation.status === 'offline';
            forceLocalAutoPause(
              isOffline ? 'offline' : 'lagged',
              isOffline
                ? 'network connection lost — playback auto-paused'
                : 'network lag detected — auto-paused so playback stays in sync',
              isOffline
                ? 'connection lost — playback paused automatically'
                : 'network lag detected — playback auto-paused'
            );
          } else if (evaluation.status === 'buffering') {
            setPlaybackHealth({
              status: 'buffering',
              message: 'slow connection detected — buffering audio…',
              updatedAt: Date.now(),
            });
          } else if (evaluation.status === 'ok' && !sdkState.paused) {
            autoPausedByLagRef.current = false;
            setPlaybackHealth({ status: 'ok', message: null, updatedAt: Date.now() });
          }
        })
        .catch(() => {
          // Ignore transient SDK state read errors
        });
    }, 2_500);

    return () => window.clearInterval(intervalId);
  }, [forceLocalAutoPause, setPlaybackHealth, status]);

  const value = useMemo<WebPlayerContextValue>(
    () => ({
      status,
      deviceId,
      errorMessage,
      activateWebPlayer,
      ensureWebPlayerReady,
      disconnectWebPlayer,
    }),
    [status, deviceId, errorMessage, activateWebPlayer, ensureWebPlayerReady, disconnectWebPlayer]
  );

  return <WebPlayerContext.Provider value={value}>{children}</WebPlayerContext.Provider>;
}

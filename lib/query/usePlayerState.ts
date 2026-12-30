'use client';

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiClientError, apiFetch, humanizeApiError } from '@/lib/query/api';
import { queryKeys } from '@/lib/query/keys';
import type { PlaybackHealth } from '@/lib/query/playback-watchdog';
import { useToast } from '@/lib/query/useToast';
import type {
  DeviceDto,
  PlaybackStateDto,
  QueueDto,
} from '@/lib/types/spotify-dto';

export type PlayerActionPayload =
  | {
      action: 'play';
      deviceId?: string;
      contextUri?: string;
      uris?: string[];
      offset?: { uri: string } | { position: number };
      positionMs?: number;
    }
  | { action: 'pause'; deviceId?: string }
  | { action: 'next'; deviceId?: string }
  | { action: 'previous'; deviceId?: string }
  | { action: 'seek'; positionMs: number; deviceId?: string }
  | { action: 'volume'; volumePercent: number; deviceId?: string }
  | { action: 'shuffle'; state: boolean; deviceId?: string }
  | { action: 'repeat'; state: 'off' | 'track' | 'context'; deviceId?: string }
  | { action: 'transfer'; deviceId: string; play?: boolean }
  | { action: 'queue'; uri: string; deviceId?: string };

export interface SdkLocalController {
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  nextTrack: () => Promise<void>;
  previousTrack: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
}

export interface SdkLifecycleActions {
  ensureReady: () => Promise<string | null>;
  activateElement: () => void;
}

export type SleepTimerMode = 'off' | 'duration' | 'end_of_track';

export interface SleepTimerState {
  mode: SleepTimerMode;
  endsAtMs: number | null;
  trackUri: string | null;
}

const DEFAULT_SLEEP_TIMER: SleepTimerState = {
  mode: 'off',
  endsAtMs: null,
  trackUri: null,
};

export interface PlayerRuntimeContextValue {
  isPremium: boolean;
  markNonPremium: () => void;
  reduceMotion: boolean;
  keyboardShortcuts: boolean;
  isSdkActive: boolean;
  sdkDeviceId: string | null;
  setSdkState: (active: boolean, deviceId: string | null) => void;
  registerSdkController: (controller: SdkLocalController | null) => void;
  getSdkController: () => SdkLocalController | null;
  registerSdkLifecycle: (actions: SdkLifecycleActions | null) => void;
  ensureSdkReady: () => Promise<string | null>;
  activateSdkElement: () => void;
  isDevicePickerOpen: boolean;
  setDevicePickerOpen: (open: boolean) => void;
  isQueueOpen: boolean;
  setQueueOpen: (open: boolean) => void;
  isLyricsOpen: boolean;
  setLyricsOpen: (open: boolean) => void;
  playbackHealth: PlaybackHealth;
  setPlaybackHealth: (health: PlaybackHealth) => void;
  sleepTimer: SleepTimerState;
  setSleepTimer: (timer: SleepTimerState) => void;
  currentUserId: string | null;
}

const DEFAULT_PLAYBACK_HEALTH: PlaybackHealth = {
  status: 'ok',
  message: null,
  updatedAt: 0,
};

const PlayerRuntimeContext = createContext<PlayerRuntimeContextValue>({
  isPremium: true,
  markNonPremium: () => undefined,
  reduceMotion: false,
  keyboardShortcuts: true,
  isSdkActive: false,
  sdkDeviceId: null,
  setSdkState: () => undefined,
  registerSdkController: () => undefined,
  getSdkController: () => null,
  registerSdkLifecycle: () => undefined,
  ensureSdkReady: async () => null,
  activateSdkElement: () => undefined,
  isDevicePickerOpen: false,
  setDevicePickerOpen: () => undefined,
  isQueueOpen: false,
  setQueueOpen: () => undefined,
  isLyricsOpen: false,
  setLyricsOpen: () => undefined,
  playbackHealth: DEFAULT_PLAYBACK_HEALTH,
  setPlaybackHealth: () => undefined,
  sleepTimer: DEFAULT_SLEEP_TIMER,
  setSleepTimer: () => undefined,
  currentUserId: null,
});

export interface PlayerRuntimeProviderProps {
  children: ReactNode;
  isPremium?: boolean;
  reduceMotion?: boolean;
  keyboardShortcuts?: boolean;
  currentUserId?: string | null;
}

export function PlayerRuntimeProvider({
  children,
  isPremium: initialPremium = true,
  reduceMotion = false,
  keyboardShortcuts = true,
  currentUserId = null,
}: PlayerRuntimeProviderProps) {
  const [downgradedToFree, setDowngradedToFree] = useState(false);
  const [isSdkActive, setIsSdkActive] = useState(false);
  const [sdkDeviceId, setSdkDeviceId] = useState<string | null>(null);
  const [isDevicePickerOpen, setDevicePickerOpen] = useState(false);
  const [isQueueOpen, setQueueOpen] = useState(false);
  const [isLyricsOpen, setLyricsOpen] = useState(false);
  const [playbackHealth, setPlaybackHealth] = useState<PlaybackHealth>(DEFAULT_PLAYBACK_HEALTH);
  const [sleepTimer, setSleepTimer] = useState<SleepTimerState>(DEFAULT_SLEEP_TIMER);
  const sdkControllerRef = useRef<SdkLocalController | null>(null);
  const sdkLifecycleRef = useRef<SdkLifecycleActions | null>(null);

  const isPremium = initialPremium && !downgradedToFree;

  const markNonPremium = useCallback(() => {
    setDowngradedToFree(true);
  }, []);

  const setSdkState = useCallback((active: boolean, deviceId: string | null) => {
    setIsSdkActive(active);
    setSdkDeviceId(deviceId);
  }, []);

  const registerSdkController = useCallback((controller: SdkLocalController | null) => {
    sdkControllerRef.current = controller;
  }, []);

  const getSdkController = useCallback(() => sdkControllerRef.current, []);

  const registerSdkLifecycle = useCallback((actions: SdkLifecycleActions | null) => {
    sdkLifecycleRef.current = actions;
  }, []);

  const ensureSdkReady = useCallback(async (): Promise<string | null> => {
    if (!sdkLifecycleRef.current) return null;
    return sdkLifecycleRef.current.ensureReady();
  }, []);

  const activateSdkElement = useCallback(() => {
    sdkLifecycleRef.current?.activateElement();
  }, []);

  const value = useMemo<PlayerRuntimeContextValue>(
    () => ({
      isPremium,
      markNonPremium,
      reduceMotion,
      keyboardShortcuts,
      isSdkActive,
      sdkDeviceId,
      setSdkState,
      registerSdkController,
      getSdkController,
      registerSdkLifecycle,
      ensureSdkReady,
      activateSdkElement,
      isDevicePickerOpen,
      setDevicePickerOpen,
      isQueueOpen,
      setQueueOpen,
      isLyricsOpen,
      setLyricsOpen,
      playbackHealth,
      setPlaybackHealth,
      sleepTimer,
      setSleepTimer,
      currentUserId,
    }),
    [
      isPremium,
      markNonPremium,
      reduceMotion,
      keyboardShortcuts,
      isSdkActive,
      sdkDeviceId,
      setSdkState,
      registerSdkController,
      getSdkController,
      registerSdkLifecycle,
      ensureSdkReady,
      activateSdkElement,
      isDevicePickerOpen,
      isQueueOpen,
      isLyricsOpen,
      playbackHealth,
      sleepTimer,
      currentUserId,
    ]
  );

  return createElement(PlayerRuntimeContext.Provider, { value }, children);
}

export function usePlayerRuntime(): PlayerRuntimeContextValue {
  return useContext(PlayerRuntimeContext);
}

/**
 * Tracks whether the document is currently visible.
 */
function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true;
    return !document.hidden;
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      setVisible(!document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return visible;
}

/**
 * Polls `/api/player/state` every 5s when visible & playing, 15s when paused,
 * and STOPS completely when `document.hidden` OR when the Web Playback SDK is active.
 */
export function usePlayerState(options?: { enabled?: boolean }) {
  const { isSdkActive } = usePlayerRuntime();
  const isVisible = useDocumentVisible();
  const queryClient = useQueryClient();
  const enabled = (options?.enabled ?? true) && !isSdkActive;

  // Refetch immediately when returning to a visible tab (unless SDK is driving state)
  useEffect(() => {
    if (isVisible && enabled) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.player.state() });
    }
  }, [isVisible, enabled, queryClient]);

  return useQuery<PlaybackStateDto | null>({
    queryKey: queryKeys.player.state(),
    queryFn: () => apiFetch<PlaybackStateDto | null>('/api/player/state'),
    enabled: enabled && isVisible,
    refetchInterval: (query) => {
      if (!isVisible || isSdkActive) return false;
      if (query.state.error instanceof ApiClientError) {
        if (
          query.state.error.code === 'unauthenticated' ||
          query.state.error.code === 'reauth_required' ||
          query.state.error.code === 'premium_required'
        ) {
          return false;
        }
      }
      const data = query.state.data;
      return data?.isPlaying ? 5_000 : 15_000;
    },
    refetchIntervalInBackground: false,
    staleTime: 2_000,
  });
}

export function usePlayerDevices(options?: { enabled?: boolean }) {
  return useQuery<{ devices: DeviceDto[] }>({
    queryKey: queryKeys.player.devices(),
    queryFn: () => apiFetch<{ devices: DeviceDto[] }>('/api/player/devices'),
    enabled: options?.enabled ?? true,
    staleTime: 5_000,
  });
}

export function usePlayerQueue(options?: { enabled?: boolean }) {
  return useQuery<QueueDto>({
    queryKey: queryKeys.player.queue(),
    queryFn: () => apiFetch<QueueDto>('/api/player/queue'),
    enabled: options?.enabled ?? true,
    staleTime: 5_000,
  });
}

function applyOptimisticPlayerAction(
  prev: PlaybackStateDto | null | undefined,
  payload: PlayerActionPayload
): PlaybackStateDto | null | undefined {
  if (!prev) return prev;
  const now = Date.now();
  switch (payload.action) {
    case 'play':
      return {
        ...prev,
        isPlaying: true,
        timestamp: now,
        progressMs: payload.positionMs ?? prev.progressMs,
      };
    case 'pause':
      return {
        ...prev,
        isPlaying: false,
        timestamp: now,
      };
    case 'seek':
      return {
        ...prev,
        progressMs: Math.max(0, payload.positionMs),
        timestamp: now,
      };
    case 'volume':
      return {
        ...prev,
        device: prev.device
          ? {
              ...prev.device,
              volumePercent: Math.max(0, Math.min(100, Math.round(payload.volumePercent))),
            }
          : prev.device,
      };
    case 'shuffle':
      return {
        ...prev,
        shuffleState: payload.state,
      };
    case 'repeat':
      return {
        ...prev,
        repeatState: payload.state,
      };
    case 'next':
    case 'previous':
      return {
        ...prev,
        progressMs: 0,
        timestamp: now,
      };
    default:
      return prev;
  }
}

export type RepeatMode = 'off' | 'context' | 'track';

/**
 * Computes the next repeat mode cleanly:
 * - With a playback context (playlist/album/artist): off -> context (repeat all) -> track (repeat 1) -> off
 * - Without a context (e.g. single searched song where Spotify disallows context repeat): off -> track (repeat 1) -> off
 */
export function getNextRepeatState(state: PlaybackStateDto | null | undefined): RepeatMode {
  const current: RepeatMode = state?.repeatState ?? 'off';
  const canRepeatContext =
    Boolean(state?.context?.uri) && !Boolean(state?.disallows?.togglingRepeatContext);

  if (current === 'off') {
    return canRepeatContext ? 'context' : 'track';
  }
  if (current === 'context') {
    return 'track';
  }
  return 'off';
}

/**
 * Optimistic player mutation hook with rollback on failure and +400ms / +1500ms revalidation.
 */
export function usePlayerAction() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const {
    isPremium,
    setDevicePickerOpen,
    isSdkActive,
    sdkDeviceId,
    getSdkController,
    ensureSdkReady,
    activateSdkElement,
    setPlaybackHealth,
    markNonPremium,
  } = usePlayerRuntime();
  const timersRef = useRef<number[]>([]);
  const autoOpenedDevicePickerRef = useRef(false);

  useEffect(() => {
    return () => {
      for (const timer of timersRef.current) {
        window.clearTimeout(timer);
      }
      timersRef.current = [];
    };
  }, []);

  const scheduleRevalidation = useCallback(() => {
    if (isSdkActive) return;
    const t1 = window.setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.player.state() });
    }, 400);
    const t2 = window.setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.player.state() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.player.queue() });
    }, 1_500);
    timersRef.current.push(t1, t2);
  }, [isSdkActive, queryClient]);

  const mutation = useMutation<
    unknown,
    Error,
    PlayerActionPayload,
    { previous: PlaybackStateDto | null | undefined }
  >({
    mutationFn: async (payload) => {
      // Unlock browser audio element synchronously inside the click/keydown gesture
      activateSdkElement();

      // Clear prior lag notice when user explicitly resumes or pauses
      if (payload.action === 'play' || payload.action === 'pause') {
        setPlaybackHealth({ status: 'ok', message: null, updatedAt: Date.now() });
      }

      // Fast path: when playing locally in the Web Playback SDK, execute transport actions
      // directly on the browser SDK instance (<15ms) instead of round-tripping through /api.
      const sdk = isSdkActive ? getSdkController() : null;
      if (sdk && !payload.deviceId) {
        try {
          if (payload.action === 'pause') {
            await sdk.pause();
            return { ok: true, local: true };
          }
          if (
            payload.action === 'play' &&
            !payload.contextUri &&
            (!payload.uris || payload.uris.length === 0)
          ) {
            await sdk.resume();
            return { ok: true, local: true };
          }
          if (payload.action === 'next') {
            await sdk.nextTrack();
            return { ok: true, local: true };
          }
          if (payload.action === 'previous') {
            await sdk.previousTrack();
            return { ok: true, local: true };
          }
          if (payload.action === 'seek') {
            await sdk.seek(payload.positionMs);
            return { ok: true, local: true };
          }
          if (payload.action === 'volume') {
            await sdk.setVolume(Math.max(0, Math.min(1, payload.volumePercent / 100)));
            return { ok: true, local: true };
          }
        } catch {
          // Fall through cleanly to the BFF route if local SDK command fails
        }
      }

      const currentPlayback = queryClient.getQueryData<PlaybackStateDto | null>(
        queryKeys.player.state()
      );
      const hasExternalActiveDevice = Boolean(
        currentPlayback?.device?.isActive &&
          (!sdkDeviceId || currentPlayback.device.id !== sdkDeviceId)
      );

      // Determine target device automatically when the user has no other active Spotify device
      let targetDeviceId = payload.deviceId;
      if (!targetDeviceId && payload.action !== 'transfer' && isPremium) {
        if (sdkDeviceId && (isSdkActive || !hasExternalActiveDevice)) {
          targetDeviceId = sdkDeviceId;
        } else if (!hasExternalActiveDevice && payload.action === 'play') {
          const readyId = await ensureSdkReady();
          if (readyId) {
            activateSdkElement();
            targetDeviceId = readyId;
          }
        }
      }

      const enrichedPayload =
        targetDeviceId && payload.action !== 'transfer'
          ? { ...payload, deviceId: targetDeviceId }
          : payload;

      try {
        return await apiFetch('/api/player/action', {
          method: 'POST',
          body: JSON.stringify(enrichedPayload),
        });
      } catch (err) {
        // Self-heal NO_ACTIVE_DEVICE automatically by connecting Winskify Web Player & retrying once
        if (
          err instanceof ApiClientError &&
          err.code === 'no_active_device' &&
          isPremium &&
          payload.action !== 'transfer'
        ) {
          const readyId = await ensureSdkReady();
          if (readyId) {
            activateSdkElement();
            if (payload.action !== 'play') {
              await apiFetch('/api/player/action', {
                method: 'POST',
                body: JSON.stringify({ action: 'transfer', deviceId: readyId, play: false }),
              }).catch(() => undefined);
              await new Promise((resolve) => window.setTimeout(resolve, 250));
            }
            return apiFetch('/api/player/action', {
              method: 'POST',
              body: JSON.stringify({ ...payload, deviceId: readyId }),
            });
          }
        }
        throw err;
      }
    },
    onMutate: async (payload) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.player.state() });
      const previous = queryClient.getQueryData<PlaybackStateDto | null>(
        queryKeys.player.state()
      );
      const next = applyOptimisticPlayerAction(previous, payload);
      if (next !== undefined) {
        queryClient.setQueryData(queryKeys.player.state(), next);
      }
      return { previous };
    },
    onError: (error, _payload, context) => {
      if (context && context.previous !== undefined) {
        queryClient.setQueryData(queryKeys.player.state(), context.previous);
      }

      if (error instanceof ApiClientError) {
        if (error.code === 'no_active_device') {
          if (!autoOpenedDevicePickerRef.current) {
            autoOpenedDevicePickerRef.current = true;
            setDevicePickerOpen(true);
          }
          showToast({
            message: 'no active device. pick a device to start playback.',
            action: {
              label: 'devices',
              onClick: () => setDevicePickerOpen(true),
            },
          });
          return;
        }
        if (error.code === 'rate_limited') {
          showToast({ message: 'slow down a moment.', variant: 'warning' });
          return;
        }
        if (error.code === 'premium_required') {
          markNonPremium();
          showToast({
            message: 'playback control needs spotify premium.',
            variant: 'warning',
          });
          return;
        }
      }
      showToast({ message: humanizeApiError(error) });
    },
    onSuccess: (_data, payload) => {
      if (payload.action === 'queue') {
        showToast('queued');
        void queryClient.invalidateQueries({ queryKey: queryKeys.player.queue() });
        return;
      }
      if (payload.action === 'transfer') {
        void queryClient.invalidateQueries({ queryKey: queryKeys.player.devices() });
      }
      scheduleRevalidation();
    },
  });

  return {
    mutatePlayerAction: mutation.mutate,
    mutatePlayerActionAsync: mutation.mutateAsync,
    isPending: mutation.isPending,
  };
}

export interface SmartShufflePayload {
  playlistId?: string;
  mode?: 'balanced' | 'discovery' | 'familiar';
}

export interface SmartShuffleResponse {
  ok: true;
  action: 'queued' | 'playing';
  mode: 'balanced' | 'discovery' | 'familiar';
  totalTracks: number;
  coreCount: number;
  discoveryCount: number;
  uniqueArtists: number;
}

/**
 * Triggers Winskify's custom Smart Shuffle algorithm (anti-clumping artist dispersion +
 * fresh discovery interleaving) with automatic Web Playback SDK auto-connect recovery.
 */
export function useSmartShuffle() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const {
    isPremium,
    isSdkActive,
    sdkDeviceId,
    ensureSdkReady,
    activateSdkElement,
    setDevicePickerOpen,
    markNonPremium,
  } = usePlayerRuntime();

  const mutation = useMutation<SmartShuffleResponse, Error, SmartShufflePayload | undefined>({
    mutationFn: async (payload = {}) => {
      activateSdkElement();

      const currentPlayback = queryClient.getQueryData<PlaybackStateDto | null>(
        queryKeys.player.state()
      );
      const hasExternalActiveDevice = Boolean(
        currentPlayback?.device?.isActive &&
          (!sdkDeviceId || currentPlayback.device.id !== sdkDeviceId)
      );

      let deviceId: string | undefined;
      if (isPremium) {
        if (sdkDeviceId && (isSdkActive || !hasExternalActiveDevice)) {
          deviceId = sdkDeviceId;
        } else if (!hasExternalActiveDevice) {
          const readyId = await ensureSdkReady();
          if (readyId) {
            activateSdkElement();
            deviceId = readyId;
          }
        }
      }

      const body = {
        ...(payload.playlistId ? { playlistId: payload.playlistId } : {}),
        ...(payload.mode ? { mode: payload.mode } : {}),
        ...(deviceId ? { deviceId } : {}),
      };

      try {
        return await apiFetch<SmartShuffleResponse>('/api/player/smart-shuffle', {
          method: 'POST',
          body: JSON.stringify(body),
        });
      } catch (err) {
        if (err instanceof ApiClientError && err.code === 'no_active_device' && isPremium) {
          const readyId = await ensureSdkReady();
          if (readyId) {
            activateSdkElement();
            return apiFetch<SmartShuffleResponse>('/api/player/smart-shuffle', {
              method: 'POST',
              body: JSON.stringify({ ...body, deviceId: readyId }),
            });
          }
        }
        throw err;
      }
    },
    onSuccess: (res) => {
      const discoveryPart =
        res.discoveryCount > 0 ? ` + ${res.discoveryCount} fresh picks` : '';
      if (res.action === 'queued') {
        showToast(
          `smart shuffle queued ${res.totalTracks} tracks (${res.coreCount} yours${discoveryPart}) — current song keeps playing`
        );
      } else {
        showToast(
          `smart shuffle playing — ${res.totalTracks} tracks (${res.coreCount} yours${discoveryPart})`
        );
      }
      window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.player.state() });
        void queryClient.invalidateQueries({ queryKey: queryKeys.player.queue() });
      }, 450);
    },
    onError: (error) => {
      if (error instanceof ApiClientError) {
        if (error.code === 'no_active_device') {
          setDevicePickerOpen(true);
          showToast({
            message: 'no active device. pick a device to start smart shuffle.',
            action: { label: 'devices', onClick: () => setDevicePickerOpen(true) },
          });
          return;
        }
        if (error.code === 'premium_required') {
          markNonPremium();
          showToast({ message: 'playback control needs spotify premium.', variant: 'warning' });
          return;
        }
      }
      showToast({ message: humanizeApiError(error), variant: 'warning' });
    },
  });

  return {
    triggerSmartShuffle: mutation.mutate,
    triggerSmartShuffleAsync: mutation.mutateAsync,
    isPending: mutation.isPending,
  };
}

/**
 * Smoothly interpolates `progressMs` using `requestAnimationFrame` when playing & motion is allowed,
 * or a 1-second discrete tick when reduced motion is enabled.
 */
export function useInterpolatedProgress(
  state: PlaybackStateDto | null | undefined,
  reduceMotionOverride?: boolean
): number {
  const { reduceMotion: prefReduceMotion, playbackHealth } = usePlayerRuntime();
  const [osReducedMotion, setOsReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setOsReducedMotion(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const reduceMotion = Boolean(reduceMotionOverride || prefReduceMotion || osReducedMotion);

  const baseProgress = state?.progressMs ?? 0;
  const durationMs = state?.item?.durationMs ?? 0;
  const isHealthy = playbackHealth.status === 'ok';
  const isPlaying = Boolean(state?.isPlaying && state?.item && isHealthy);
  const anchorTimeRef = useRef<number>(Date.now());
  const [displayProgress, setDisplayProgress] = useState<number>(baseProgress);

  useEffect(() => {
    anchorTimeRef.current = Date.now();
    setDisplayProgress(baseProgress);
  }, [baseProgress, state?.timestamp, state?.item?.id, isPlaying]);

  useEffect(() => {
    if (!isPlaying) {
      setDisplayProgress(baseProgress);
      return;
    }

    const computeNext = () => {
      const elapsed = Date.now() - anchorTimeRef.current;
      const next = baseProgress + Math.max(0, elapsed);
      return durationMs > 0 ? Math.min(durationMs, next) : next;
    };

    if (reduceMotion) {
      const intervalId = window.setInterval(() => {
        setDisplayProgress(computeNext());
      }, 1_000);
      return () => window.clearInterval(intervalId);
    }

    let rafId = 0;
    const tick = () => {
      setDisplayProgress(computeNext());
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, baseProgress, durationMs, reduceMotion]);

  return displayProgress;
}

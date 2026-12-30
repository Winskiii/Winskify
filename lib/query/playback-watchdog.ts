// Pure state-machine evaluator for detecting Spotify Web Playback SDK audio stalls / network lag.

export type PlaybackHealthStatus = 'ok' | 'buffering' | 'lagged' | 'offline';

export interface PlaybackHealth {
  status: PlaybackHealthStatus;
  message: string | null;
  updatedAt: number;
}

export interface WatchdogSnapshot {
  trackUri: string | null;
  positionMs: number;
  observedAtMs: number;
  consecutiveStalls: number;
}

export interface WatchdogSample {
  isPlaying: boolean;
  trackUri: string | null;
  positionMs: number;
  nowMs: number;
  isOnline: boolean;
}

export interface WatchdogEvaluation {
  nextSnapshot: WatchdogSnapshot;
  status: PlaybackHealthStatus;
  shouldAutoPause: boolean;
}

const MIN_ELAPSED_MS = 2_000;
const MIN_PROGRESS_ADVANCE_MS = 250;
const AUTO_PAUSE_STALL_THRESHOLD = 2;

export function createInitialWatchdogSnapshot(): WatchdogSnapshot {
  return {
    trackUri: null,
    positionMs: 0,
    observedAtMs: 0,
    consecutiveStalls: 0,
  };
}

/**
 * Evaluates a live SDK playback sample against the previous snapshot.
 * - Offline while playing => immediate auto-pause ('offline')
 * - 1st stalled check (~2.5s without >= 250ms position advance) => 'buffering'
 * - 2nd consecutive stalled check (~5s without audio progress) => auto-pause ('lagged')
 * - Any normal position advance or track change => resets stall counter to 'ok'
 */
export function evaluatePlaybackStall(
  prev: WatchdogSnapshot,
  sample: WatchdogSample
): WatchdogEvaluation {
  if (!sample.isOnline) {
    return {
      nextSnapshot: {
        trackUri: sample.trackUri,
        positionMs: sample.positionMs,
        observedAtMs: sample.nowMs,
        consecutiveStalls: 0,
      },
      status: 'offline',
      shouldAutoPause: sample.isPlaying,
    };
  }

  if (!sample.isPlaying || !sample.trackUri) {
    return {
      nextSnapshot: {
        trackUri: sample.trackUri,
        positionMs: sample.positionMs,
        observedAtMs: sample.nowMs,
        consecutiveStalls: 0,
      },
      status: 'ok',
      shouldAutoPause: false,
    };
  }

  // First sample or track changed -> establish baseline
  if (prev.observedAtMs === 0 || prev.trackUri !== sample.trackUri) {
    return {
      nextSnapshot: {
        trackUri: sample.trackUri,
        positionMs: sample.positionMs,
        observedAtMs: sample.nowMs,
        consecutiveStalls: 0,
      },
      status: 'ok',
      shouldAutoPause: false,
    };
  }

  const elapsedMs = sample.nowMs - prev.observedAtMs;
  if (elapsedMs < MIN_ELAPSED_MS) {
    return {
      nextSnapshot: prev,
      status: prev.consecutiveStalls > 0 ? 'buffering' : 'ok',
      shouldAutoPause: false,
    };
  }

  const advancedMs = sample.positionMs - prev.positionMs;
  if (advancedMs >= MIN_PROGRESS_ADVANCE_MS) {
    return {
      nextSnapshot: {
        trackUri: sample.trackUri,
        positionMs: sample.positionMs,
        observedAtMs: sample.nowMs,
        consecutiveStalls: 0,
      },
      status: 'ok',
      shouldAutoPause: false,
    };
  }

  // Playback claims isPlaying=true, yet real audio position did not advance
  const nextStalls = prev.consecutiveStalls + 1;
  const shouldAutoPause = nextStalls >= AUTO_PAUSE_STALL_THRESHOLD;

  return {
    nextSnapshot: {
      trackUri: sample.trackUri,
      positionMs: sample.positionMs,
      observedAtMs: sample.nowMs,
      consecutiveStalls: shouldAutoPause ? 0 : nextStalls,
    },
    status: shouldAutoPause ? 'lagged' : 'buffering',
    shouldAutoPause,
  };
}

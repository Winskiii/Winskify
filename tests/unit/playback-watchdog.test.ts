import { describe, expect, it } from 'vitest';
import {
  createInitialWatchdogSnapshot,
  evaluatePlaybackStall,
} from '@/lib/query/playback-watchdog';

describe('lib/query/playback-watchdog', () => {
  it('stays ok when audio position advances normally', () => {
    const s0 = createInitialWatchdogSnapshot();
    const r1 = evaluatePlaybackStall(s0, {
      isPlaying: true,
      trackUri: 'spotify:track:1',
      positionMs: 10_000,
      nowMs: 1_000,
      isOnline: true,
    });
    expect(r1.status).toBe('ok');
    expect(r1.shouldAutoPause).toBe(false);

    const r2 = evaluatePlaybackStall(r1.nextSnapshot, {
      isPlaying: true,
      trackUri: 'spotify:track:1',
      positionMs: 12_500,
      nowMs: 3_500,
      isOnline: true,
    });
    expect(r2.status).toBe('ok');
    expect(r2.shouldAutoPause).toBe(false);
  });

  it('transitions to buffering on 1st stall and auto-pauses with lagged on 2nd consecutive stall', () => {
    const s0 = createInitialWatchdogSnapshot();
    const base = evaluatePlaybackStall(s0, {
      isPlaying: true,
      trackUri: 'spotify:track:1',
      positionMs: 75_000,
      nowMs: 10_000,
      isOnline: true,
    });

    // 1st stall after 2.5s (position stuck at 75_000)
    const stall1 = evaluatePlaybackStall(base.nextSnapshot, {
      isPlaying: true,
      trackUri: 'spotify:track:1',
      positionMs: 75_000,
      nowMs: 12_500,
      isOnline: true,
    });
    expect(stall1.status).toBe('buffering');
    expect(stall1.shouldAutoPause).toBe(false);

    // 2nd consecutive stall after another 2.5s -> auto-pause!
    const stall2 = evaluatePlaybackStall(stall1.nextSnapshot, {
      isPlaying: true,
      trackUri: 'spotify:track:1',
      positionMs: 75_000,
      nowMs: 15_000,
      isOnline: true,
    });
    expect(stall2.status).toBe('lagged');
    expect(stall2.shouldAutoPause).toBe(true);
  });

  it('auto-pauses immediately when browser goes offline while playing', () => {
    const s0 = createInitialWatchdogSnapshot();
    const res = evaluatePlaybackStall(s0, {
      isPlaying: true,
      trackUri: 'spotify:track:1',
      positionMs: 20_000,
      nowMs: 5_000,
      isOnline: false,
    });
    expect(res.status).toBe('offline');
    expect(res.shouldAutoPause).toBe(true);
  });

  it('resets stall count when track changes or recovers', () => {
    const s0 = createInitialWatchdogSnapshot();
    const base = evaluatePlaybackStall(s0, {
      isPlaying: true,
      trackUri: 'spotify:track:1',
      positionMs: 30_000,
      nowMs: 1_000,
      isOnline: true,
    });
    const stall1 = evaluatePlaybackStall(base.nextSnapshot, {
      isPlaying: true,
      trackUri: 'spotify:track:1',
      positionMs: 30_000,
      nowMs: 3_500,
      isOnline: true,
    });
    expect(stall1.status).toBe('buffering');

    const recovered = evaluatePlaybackStall(stall1.nextSnapshot, {
      isPlaying: true,
      trackUri: 'spotify:track:1',
      positionMs: 31_200,
      nowMs: 6_000,
      isOnline: true,
    });
    expect(recovered.status).toBe('ok');
    expect(recovered.shouldAutoPause).toBe(false);
  });
});

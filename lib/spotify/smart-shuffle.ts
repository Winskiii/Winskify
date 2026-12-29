// Pure, deterministic-testable Winskify Smart Shuffle algorithm.
// Combines anti-clumping artist-dispersion scheduling with adaptive discovery interleaving.

export type SmartShuffleMode = 'balanced' | 'discovery' | 'familiar';

export interface SmartShuffleTrackInput {
  id: string;
  uri: string;
  name: string;
  primaryArtistKey: string;
  primaryArtistName: string;
}

export interface SmartShuffleItem extends SmartShuffleTrackInput {
  source: 'core' | 'discovery';
}

export interface SmartShuffleOptions {
  mode?: SmartShuffleMode;
  maxTracks?: number;
  /** Optional URI to avoid placing at index 0 (e.g. currently playing track). */
  avoidFirstUri?: string | null;
  /** Optional PRNG in [0, 1) for deterministic unit testing. */
  rng?: () => number;
}

export interface SmartShuffleResult {
  items: SmartShuffleItem[];
  coreCount: number;
  discoveryCount: number;
  uniqueArtists: number;
}

function fisherYatesShuffle<T>(arr: readonly T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Anti-clumping artist-dispersion shuffler:
 * 1. Groups tracks by primary artist and Fisher-Yates shuffles within each artist bucket.
 * 2. Iteratively selects the next track from the artist with the highest remaining count
 *    that is NOT inside the recent artist cooldown window (last 2 artists played),
 *    breaking ties randomly so every run feels fresh.
 */
function disperseByArtist<T extends SmartShuffleTrackInput>(
  tracks: readonly T[],
  rng: () => number
): T[] {
  if (tracks.length <= 1) return [...tracks];

  const buckets = new Map<string, T[]>();
  for (const track of tracks) {
    const key = track.primaryArtistKey || track.uri;
    const existing = buckets.get(key);
    if (existing) {
      existing.push(track);
    } else {
      buckets.set(key, [track]);
    }
  }

  for (const [key, list] of buckets.entries()) {
    buckets.set(key, fisherYatesShuffle(list, rng));
  }

  const result: T[] = [];
  const recentArtists: string[] = [];
  const cooldownWindow = Math.min(2, Math.max(1, buckets.size - 1));

  while (buckets.size > 0) {
    const entries = Array.from(buckets.entries());

    // Prefer artists outside the recent cooldown window
    let candidates = entries.filter(([key]) => !recentArtists.includes(key));
    if (candidates.length === 0) {
      // Relax cooldown by 1 if necessary
      const immediateLast = recentArtists[recentArtists.length - 1];
      candidates = entries.filter(([key]) => key !== immediateLast);
    }
    if (candidates.length === 0) {
      candidates = entries;
    }

    // Pick among the top remaining-count buckets (with slight randomness to avoid rigid cycles)
    let maxRemaining = 0;
    for (const [, list] of candidates) {
      if (list.length > maxRemaining) maxRemaining = list.length;
    }
    const topBand = candidates.filter(([, list]) => list.length >= Math.max(1, maxRemaining - 1));
    const chosenEntry = topBand[Math.floor(rng() * topBand.length)] ?? candidates[0]!;
    const [chosenKey, chosenList] = chosenEntry;

    const nextTrack = chosenList.pop();
    if (nextTrack) {
      result.push(nextTrack);
      recentArtists.push(chosenKey);
      if (recentArtists.length > cooldownWindow) {
        recentArtists.shift();
      }
    }

    if (chosenList.length === 0) {
      buckets.delete(chosenKey);
    }
  }

  return result;
}

const DISCOVERY_CADENCE: Record<SmartShuffleMode, number> = {
  balanced: 3, // 1 fresh discovery track after every 3 core tracks (~25%)
  discovery: 2, // 1 fresh discovery track after every 2 core tracks (~33%)
  familiar: 5, // 1 fresh discovery track after every 5 core tracks (~17%)
};

/**
 * Builds a Winskify Smart Shuffle queue:
 * - Deduplicates all URIs across core and discovery pools
 * - Disperses core tracks so the same artist never clumps back-to-back when avoidable
 * - Interleaves fresh discovery tracks at a musical cadence without colliding with adjacent artists
 */
export function buildSmartShuffleOrder(
  coreTracks: readonly SmartShuffleTrackInput[],
  discoveryTracks: readonly SmartShuffleTrackInput[],
  options: SmartShuffleOptions = {}
): SmartShuffleResult {
  const mode: SmartShuffleMode = options.mode ?? 'balanced';
  const maxTracks = Math.min(Math.max(options.maxTracks ?? 45, 1), 80);
  const rng = options.rng ?? Math.random;

  const seenUris = new Set<string>();
  const uniqueCore: SmartShuffleTrackInput[] = [];
  for (const t of coreTracks) {
    if (!t.uri || seenUris.has(t.uri)) continue;
    seenUris.add(t.uri);
    uniqueCore.push(t);
  }

  const uniqueDiscovery: SmartShuffleTrackInput[] = [];
  for (const t of discoveryTracks) {
    if (!t.uri || seenUris.has(t.uri)) continue;
    seenUris.add(t.uri);
    uniqueDiscovery.push(t);
  }

  const dispersedCore = disperseByArtist(uniqueCore, rng);
  const dispersedDiscovery = disperseByArtist(uniqueDiscovery, rng);

  // Avoid starting with the exact track already playing if we have alternatives
  if (
    options.avoidFirstUri &&
    dispersedCore.length > 1 &&
    dispersedCore[0]?.uri === options.avoidFirstUri
  ) {
    const first = dispersedCore.shift()!;
    dispersedCore.push(first);
  }

  const cadence = DISCOVERY_CADENCE[mode];
  const merged: SmartShuffleItem[] = [];
  let coreIdx = 0;
  let discIdx = 0;
  let coreSinceLastDiscovery = 0;

  while (merged.length < maxTracks && (coreIdx < dispersedCore.length || discIdx < dispersedDiscovery.length)) {
    const shouldInsertDiscovery =
      discIdx < dispersedDiscovery.length &&
      (coreIdx >= dispersedCore.length || coreSinceLastDiscovery >= cadence);

    if (shouldInsertDiscovery) {
      // Avoid immediate artist collision with previous track when another discovery pick exists
      const prevArtist = merged[merged.length - 1]?.primaryArtistKey;
      if (prevArtist && dispersedDiscovery[discIdx]?.primaryArtistKey === prevArtist) {
        for (let k = discIdx + 1; k < dispersedDiscovery.length; k += 1) {
          if (dispersedDiscovery[k]?.primaryArtistKey !== prevArtist) {
            const tmp = dispersedDiscovery[discIdx]!;
            dispersedDiscovery[discIdx] = dispersedDiscovery[k]!;
            dispersedDiscovery[k] = tmp;
            break;
          }
        }
      }
      const nextDisc = dispersedDiscovery[discIdx]!;
      discIdx += 1;
      merged.push({ ...nextDisc, source: 'discovery' });
      coreSinceLastDiscovery = 0;
    } else if (coreIdx < dispersedCore.length) {
      const nextCore = dispersedCore[coreIdx]!;
      coreIdx += 1;
      merged.push({ ...nextCore, source: 'core' });
      coreSinceLastDiscovery += 1;
    }
  }

  const uniqueArtistKeys = new Set(merged.map((m) => m.primaryArtistKey).filter(Boolean));
  const coreCount = merged.filter((m) => m.source === 'core').length;
  const discoveryCount = merged.length - coreCount;

  return {
    items: merged,
    coreCount,
    discoveryCount,
    uniqueArtists: uniqueArtistKeys.size,
  };
}

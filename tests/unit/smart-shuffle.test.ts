import { describe, expect, it } from 'vitest';
import {
  buildSmartShuffleOrder,
  type SmartShuffleTrackInput,
} from '@/lib/spotify/smart-shuffle';

function makeTrack(id: string, artist: string): SmartShuffleTrackInput {
  return {
    id,
    uri: `spotify:track:${id}`,
    name: `Track ${id}`,
    primaryArtistKey: artist.toLowerCase(),
    primaryArtistName: artist,
  };
}

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('lib/spotify/smart-shuffle', () => {
  it('prevents back-to-back same-artist clumping when multiple artists exist', () => {
    const core = [
      makeTrack('a1', 'Artist A'),
      makeTrack('a2', 'Artist A'),
      makeTrack('a3', 'Artist A'),
      makeTrack('b1', 'Artist B'),
      makeTrack('b2', 'Artist B'),
      makeTrack('b3', 'Artist B'),
      makeTrack('c1', 'Artist C'),
      makeTrack('c2', 'Artist C'),
      makeTrack('c3', 'Artist C'),
    ];

    const res = buildSmartShuffleOrder(core, [], {
      mode: 'balanced',
      rng: createSeededRng(42),
    });

    expect(res.items.length).toBe(9);
    expect(res.coreCount).toBe(9);
    expect(res.discoveryCount).toBe(0);
    expect(res.uniqueArtists).toBe(3);

    for (let i = 1; i < res.items.length; i += 1) {
      expect(res.items[i]!.primaryArtistKey).not.toBe(res.items[i - 1]!.primaryArtistKey);
    }
  });

  it('interleaves fresh discovery tracks at the balanced 3:1 cadence and deduplicates URIs', () => {
    const core = [
      makeTrack('c1', 'Alpha'),
      makeTrack('c2', 'Beta'),
      makeTrack('c3', 'Gamma'),
      makeTrack('c4', 'Delta'),
      makeTrack('c5', 'Epsilon'),
      makeTrack('c6', 'Zeta'),
      makeTrack('c1', 'Alpha'), // duplicate
    ];

    const discovery = [
      makeTrack('c2', 'Beta'), // duplicate from core -> must be excluded
      makeTrack('d1', 'NewOne'),
      makeTrack('d2', 'NewTwo'),
    ];

    const res = buildSmartShuffleOrder(core, discovery, {
      mode: 'balanced',
      rng: createSeededRng(99),
    });

    expect(res.coreCount).toBe(6);
    expect(res.discoveryCount).toBe(2);
    expect(res.items.length).toBe(8);

    // Every URI must be unique
    const uris = new Set(res.items.map((x) => x.uri));
    expect(uris.size).toBe(8);

    // First discovery track appears right after 3 core tracks (index 3)
    expect(res.items[3]!.source).toBe('discovery');
    // Second discovery track appears right after next 3 core tracks (index 7)
    expect(res.items[7]!.source).toBe('discovery');
  });

  it('avoids putting avoidFirstUri at index 0 when other core tracks exist', () => {
    const core = [makeTrack('t1', 'SoloA'), makeTrack('t2', 'SoloB')];
    const res = buildSmartShuffleOrder(core, [], {
      avoidFirstUri: 'spotify:track:t1',
      rng: () => 0,
    });
    expect(res.items[0]!.uri).not.toBe('spotify:track:t1');
  });
});

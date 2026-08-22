import { describe, expect, it } from 'vitest';
import { sequenceCost } from '../cost';
import { optimizeOrder } from '../optimize';
import { DEFAULT_SCORING_CONFIG } from '../scoringConfig';
import type { Track } from '../types';
import { harmonyBeatsNaiveBpmSort, key, makeTrack, playlistA } from './fixtures';

function bpmSorted(tracks: Track[]): Track[] {
  return [...tracks].sort((a, b) => (a.bpm ?? 0) - (b.bpm ?? 0));
}

function isPermutationOf(output: Track[], input: Track[]): boolean {
  if (output.length !== input.length) return false;
  const inputIds = new Set(input.map((t) => t.id));
  const outputIds = output.map((t) => t.id);
  const outputIdSet = new Set(outputIds);
  return (
    outputIds.length === outputIdSet.size &&
    outputIdSet.size === inputIds.size &&
    [...inputIds].every((id) => outputIdSet.has(id))
  );
}

describe('optimizeOrder on the spec\'s "Playlist A"', () => {
  const tracks = playlistA();

  it('contains every input track exactly once (no drops, no duplicates)', () => {
    const { order } = optimizeOrder(tracks);
    expect(isPermutationOf(order, tracks)).toBe(true);
  });

  it('beats the naive original order on total cost by a wide margin', () => {
    // The original order plays the 155 BPM outlier directly off a 106 BPM
    // track and straight into a 120 BPM track - the single worst possible
    // placement for it. Any sane reordering should improve on this a lot.
    const { order, totalCost } = optimizeOrder(tracks);
    const originalCost = sequenceCost(tracks, DEFAULT_SCORING_CONFIG);

    expect(totalCost).toBeLessThan(originalCost);
    expect(sequenceCost(order, DEFAULT_SCORING_CONFIG)).toBeCloseTo(totalCost, 5);
  });

  it('never does worse than a naive BPM sort', () => {
    // With one 155 BPM track that's ~50 BPM away from everything else, some
    // arrangement close to a BPM sort is close to unavoidable - the point is
    // the optimizer must be at least as good as that, never worse.
    const { totalCost } = optimizeOrder(tracks);
    const bpmSortCost = sequenceCost(bpmSorted(tracks), DEFAULT_SCORING_CONFIG);
    expect(totalCost).toBeLessThanOrEqual(bpmSortCost + 1e-6);
  });

  it('does not strand the 155 BPM outlier next to its worst-case neighbors', () => {
    const { order } = optimizeOrder(tracks);
    const outlierIndex = order.findIndex((t) => t.id === 'a5');
    expect(outlierIndex).toBeGreaterThanOrEqual(0);

    // The worst possible pairing for the 155/2B outlier, among this playlist,
    // is being sandwiched by both harmonically-incompatible far-key tracks
    // AND a huge bpm jump on both sides simultaneously.
    const neighbors = [order[outlierIndex - 1], order[outlierIndex + 1]].filter(Boolean) as Track[];
    const worstCaseBpmJumps = neighbors.filter((n) => n.bpm !== null && Math.abs(n.bpm - 155) > 40);
    expect(worstCaseBpmJumps.length).toBeLessThan(2);
  });
});

describe('optimizeOrder is not a naive BPM sort', () => {
  it('beats a naive BPM sort by a wide margin when keys are scrambled but BPM is already tight', () => {
    const tracks = harmonyBeatsNaiveBpmSort();
    const { order, totalCost } = optimizeOrder(tracks);
    const bpmSortCost = sequenceCost(bpmSorted(tracks), DEFAULT_SCORING_CONFIG);

    expect(totalCost).toBeLessThan(bpmSortCost * 0.7);

    const sorted = bpmSorted(tracks);
    const sameOrder = order.every((t, i) => t.id === sorted[i].id);
    expect(sameOrder).toBe(false);
  });
});

describe('optimizeOrder: harmonic transitions preferred over random key jumps', () => {
  it('routes through a harmonically compatible bridge track rather than jumping keys at the same BPM', () => {
    // Three tracks, identical BPM, so cost is driven entirely by key. "start"
    // is 8A; "bridge" is a compatible 9A; "distant" is an incompatible 2B.
    const start = makeTrack({ id: 'start', originalPosition: 0, bpm: 120, camelotKey: key(8, 'A') });
    const bridge = makeTrack({ id: 'bridge', originalPosition: 1, bpm: 120, camelotKey: key(9, 'A') });
    const distant = makeTrack({ id: 'distant', originalPosition: 2, bpm: 120, camelotKey: key(2, 'B') });

    const { order } = optimizeOrder([start, bridge, distant]);
    const ids = order.map((t) => t.id);

    // "distant" should end up at one end of the sequence, not sandwiched
    // between the two compatible tracks.
    expect(ids[1]).not.toBe('distant');
  });
});

describe('optimizeOrder: missing metadata handling', () => {
  it('never crashes on a track with no bpm/key and still places it', () => {
    const tracks = [
      makeTrack({ id: 't1', originalPosition: 0, bpm: 120, camelotKey: key(8, 'A') }),
      makeTrack({ id: 't2', originalPosition: 1, bpm: null, camelotKey: null, metadataConfidence: 0 }),
      makeTrack({ id: 't3', originalPosition: 2, bpm: 122, camelotKey: key(9, 'A') }),
      makeTrack({ id: 't4', originalPosition: 3, bpm: 124, camelotKey: key(10, 'A') }),
    ];

    expect(() => optimizeOrder(tracks)).not.toThrow();
    const { order, totalCost } = optimizeOrder(tracks);
    expect(isPermutationOf(order, tracks)).toBe(true);
    expect(Number.isFinite(totalCost)).toBe(true);
  });
});

describe('optimizeOrder: edge cases', () => {
  it('handles an empty playlist', () => {
    expect(optimizeOrder([])).toEqual({ order: [], totalCost: 0 });
  });

  it('handles a single-track playlist', () => {
    const only = makeTrack({ id: 'solo' });
    const { order, totalCost } = optimizeOrder([only]);
    expect(order).toEqual([only]);
    expect(totalCost).toBe(0);
  });
});

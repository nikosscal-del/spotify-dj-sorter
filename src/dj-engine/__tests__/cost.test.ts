import { describe, expect, it } from 'vitest';
import { bpmTransitionCost, transitionCost } from '../cost';
import { DEFAULT_SCORING_CONFIG } from '../scoringConfig';
import { key, makeTrack } from './fixtures';

describe('bpmTransitionCost', () => {
  const weights = DEFAULT_SCORING_CONFIG;

  it('is cheap for small differences', () => {
    expect(bpmTransitionCost(100, 102, weights)).toBeLessThan(5);
  });

  it('grows much faster than linearly once past the jump threshold', () => {
    const smallJump = bpmTransitionCost(100, 106, weights); // +6, under threshold
    const bigJump = bpmTransitionCost(100, 155, weights); // +55, way over threshold
    // 55 is ~9x the bpm delta of 6, but the cost should be far more than 9x
    // because of the quadratic penalty beyond the threshold.
    expect(bigJump).toBeGreaterThan(smallJump * 20);
  });

  it('treats missing bpm data as a moderate flat cost, not zero or infinite', () => {
    const cost = bpmTransitionCost(null, 120, weights);
    expect(cost).toBe(weights.missingMetadataPenalty);
    expect(cost).toBeGreaterThan(0);
    expect(Number.isFinite(cost)).toBe(true);
  });

  it('penalizes downward moves slightly more than the same-size upward move', () => {
    const up = bpmTransitionCost(100, 105, weights);
    const down = bpmTransitionCost(100, 95, weights);
    expect(down).toBeGreaterThan(up);
    // ...but not drastically - a small decrease must stay cheap enough that a
    // much better key transition can outweigh it (spec requirement).
    expect(down).toBeLessThan(up * 2);
  });
});

describe('transitionCost: small BPM decrease beaten by much better harmony', () => {
  it('prefers a slightly-lower-BPM harmonically compatible track over a slightly-higher-BPM incompatible one', () => {
    const from = makeTrack({ id: 'from', originalPosition: 0, bpm: 120, camelotKey: key(8, 'A') });

    // Option A: BPM dips a little, but the key transition is excellent (relative major).
    const optionA = makeTrack({ id: 'a', originalPosition: 10, bpm: 117, camelotKey: key(8, 'B') });
    // Option B: BPM ticks up a little, but the key transition is terrible.
    const optionB = makeTrack({ id: 'b', originalPosition: 10, bpm: 123, camelotKey: key(2, 'A') });

    const costA = transitionCost(from, optionA, DEFAULT_SCORING_CONFIG, 20);
    const costB = transitionCost(from, optionB, DEFAULT_SCORING_CONFIG, 20);

    expect(costA).toBeLessThan(costB);
  });
});

describe('transitionCost: missing metadata never produces NaN/Infinity', () => {
  it('handles a track with no bpm or key at all', () => {
    const a = makeTrack({ id: 'a', originalPosition: 0, bpm: 120, camelotKey: key(8, 'A') });
    const b = makeTrack({ id: 'b', originalPosition: 1, bpm: null, camelotKey: null });

    const cost = transitionCost(a, b, DEFAULT_SCORING_CONFIG, 2);
    expect(Number.isFinite(cost)).toBe(true);
    expect(cost).toBeGreaterThan(0);
  });
});

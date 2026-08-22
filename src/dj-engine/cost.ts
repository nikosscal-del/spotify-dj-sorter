import { keyTransitionCost } from './camelot';
import type { ScoringConfig, Track } from './types';

export function bpmTransitionCost(
  a: Track['bpm'],
  b: Track['bpm'],
  weights: Pick<ScoringConfig, 'bpmLinearWeight' | 'bpmJumpThreshold' | 'bpmJumpPenaltyWeight' | 'bpmDownwardMultiplier' | 'missingMetadataPenalty'>,
): number {
  if (a === null || b === null) return weights.missingMetadataPenalty;

  const diff = b - a; // signed: positive = tempo increases
  const absDiff = Math.abs(diff);
  const overflow = Math.max(0, absDiff - weights.bpmJumpThreshold);

  const base = weights.bpmLinearWeight * absDiff + weights.bpmJumpPenaltyWeight * overflow * overflow;
  return diff < 0 ? base * weights.bpmDownwardMultiplier : base;
}

export function keyCost(
  a: Track['camelotKey'],
  b: Track['camelotKey'],
  weights: Pick<ScoringConfig, 'keyNumberDistanceWeight' | 'keyLetterMismatchWeight' | 'missingMetadataPenalty'>,
): number {
  if (a === null || b === null) return weights.missingMetadataPenalty;
  return keyTransitionCost(a, b, weights);
}

/**
 * Total cost of playing `b` immediately after `a`. Lower is better. This is
 * the single source of truth the optimizer minimizes over the whole
 * sequence - it is never used to just sort tracks in isolation.
 */
export function transitionCost(a: Track, b: Track, config: ScoringConfig, trackCount: number): number {
  const bpm = bpmTransitionCost(a.bpm, b.bpm, config);
  const key = keyCost(a.camelotKey, b.camelotKey, config);

  const positionDiff = Math.abs(a.originalPosition - b.originalPosition);
  const orderTiebreak = config.originalOrderWeight * (positionDiff / Math.max(1, trackCount));

  return bpm + key + orderTiebreak;
}

/** Sum of consecutive transition costs for a full ordered sequence (open path, no wraparound). */
export function sequenceCost(order: Track[], config: ScoringConfig): number {
  let total = 0;
  for (let i = 0; i < order.length - 1; i++) {
    total += transitionCost(order[i], order[i + 1], config, order.length);
  }
  return total;
}

import type { ScoringConfig } from './types';

/**
 * Every tunable weight the DJ scoring model uses, in one place. Nothing in
 * camelot.ts / cost.ts / optimize.ts should hardcode a magic number that
 * belongs here.
 */
export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  bpmLinearWeight: 1,
  bpmJumpThreshold: 8,
  bpmJumpPenaltyWeight: 0.6,
  bpmDownwardMultiplier: 1.15,
  keyNumberDistanceWeight: 6,
  keyLetterMismatchWeight: 5,
  missingMetadataPenalty: 12,
  originalOrderWeight: 0.02,
  maxIterations: 4000,
};

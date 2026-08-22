import { transitionCost } from './cost';
import type { ScoringConfig, Track } from './types';

/**
 * Chooses which track a generated DJ order should open with. Kept as a
 * pluggable strategy (rather than baked into the optimizer) so a future
 * "always start with the original first track" mode can be added without
 * touching the optimizer itself.
 */
export type StartTrackStrategy = (tracks: Track[], config: ScoringConfig) => Track;

/**
 * Default v1 strategy: prefer a track that is cheap to transition into/out of
 * relative to the rest of the playlist (low median pairwise cost), with a
 * mild bias toward lower BPM since DJ sets conventionally open at lower energy.
 */
export const lowestFrictionStart: StartTrackStrategy = (tracks, config) => {
  if (tracks.length === 0) {
    throw new Error('cannot choose a start track from an empty playlist');
  }
  if (tracks.length === 1) return tracks[0];

  let best = tracks[0];
  let bestScore = Infinity;

  for (const candidate of tracks) {
    const costs = tracks
      .filter((t) => t.id !== candidate.id)
      .map((other) => transitionCost(candidate, other, config, tracks.length))
      .sort((a, b) => a - b);
    const median = costs[Math.floor(costs.length / 2)];
    const bpmBias = candidate.bpm !== null ? candidate.bpm * 0.05 : 0;
    const score = median + bpmBias;

    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  return best;
};

/** Preserves the original playlist's first track as the opener. */
export const originalFirstTrackStart: StartTrackStrategy = (tracks) => tracks[0];

import { sequenceCost, transitionCost } from './cost';
import { DEFAULT_SCORING_CONFIG } from './scoringConfig';
import { lowestFrictionStart, type StartTrackStrategy } from './startStrategy';
import type { ScoringConfig, Track } from './types';

export interface OptimizeResult {
  order: Track[];
  totalCost: number;
}

// Above this size, cheapest-insertion's O(n^3) construction gets too slow for
// an interactive UI, so fall back to a cheaper nearest-neighbor-chain build
// (still followed by the same local-search refinement pass).
const LARGE_PLAYLIST_THRESHOLD = 500;

/**
 * Produces a DJ-style ordering of `tracks` by minimizing total transition
 * cost (BPM + harmonic + tiebreak) across the *whole* sequence - not a
 * greedy nearest-neighbor chain, which tends to end well but degrade badly
 * near the end. Construction (cheapest insertion) considers the entire
 * partial tour for every insertion; refinement (2-opt/Or-opt with simulated
 * annealing acceptance) then improves on that globally.
 */
export function optimizeOrder(
  tracks: Track[],
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
  chooseStart: StartTrackStrategy = lowestFrictionStart,
): OptimizeResult {
  if (tracks.length === 0) return { order: [], totalCost: 0 };
  if (tracks.length === 1) return { order: [...tracks], totalCost: 0 };

  const constructed =
    tracks.length > LARGE_PLAYLIST_THRESHOLD
      ? nearestNeighborConstruct(tracks, config, chooseStart)
      : cheapestInsertionConstruct(tracks, config, chooseStart);

  const refined = refineOrder(constructed, config);

  return { order: refined, totalCost: sequenceCost(refined, config) };
}

// --- Construction ---------------------------------------------------------

function insertionDelta(order: Track[], candidate: Track, pos: number, config: ScoringConfig): number {
  const n = order.length;
  const trackCount = n + 1;

  if (pos === 0) return transitionCost(candidate, order[0], config, trackCount);
  if (pos === n) return transitionCost(order[n - 1], candidate, config, trackCount);

  const before = order[pos - 1];
  const after = order[pos];
  return (
    transitionCost(before, candidate, config, trackCount) +
    transitionCost(candidate, after, config, trackCount) -
    transitionCost(before, after, config, trackCount)
  );
}

function cheapestInsertionConstruct(
  tracks: Track[],
  config: ScoringConfig,
  chooseStart: StartTrackStrategy,
): Track[] {
  const start = chooseStart(tracks, config);
  const order: Track[] = [start];
  const remaining = tracks.filter((t) => t.id !== start.id);

  while (remaining.length > 0) {
    let bestCandidateIndex = -1;
    let bestPosition = 0;
    let bestDelta = Infinity;

    for (let ci = 0; ci < remaining.length; ci++) {
      const candidate = remaining[ci];
      for (let pos = 0; pos <= order.length; pos++) {
        const delta = insertionDelta(order, candidate, pos, config);
        if (delta < bestDelta) {
          bestDelta = delta;
          bestCandidateIndex = ci;
          bestPosition = pos;
        }
      }
    }

    const [chosen] = remaining.splice(bestCandidateIndex, 1);
    order.splice(bestPosition, 0, chosen);
  }

  return order;
}

function nearestNeighborConstruct(
  tracks: Track[],
  config: ScoringConfig,
  chooseStart: StartTrackStrategy,
): Track[] {
  const start = chooseStart(tracks, config);
  const order: Track[] = [start];
  const remaining = new Map(tracks.map((t) => [t.id, t] as const));
  remaining.delete(start.id);

  while (remaining.size > 0) {
    const last = order[order.length - 1];
    let bestId: string | null = null;
    let bestCost = Infinity;

    for (const candidate of remaining.values()) {
      const cost = transitionCost(last, candidate, config, tracks.length);
      if (cost < bestCost) {
        bestCost = cost;
        bestId = candidate.id;
      }
    }

    const chosen = remaining.get(bestId as string)!;
    remaining.delete(bestId as string);
    order.push(chosen);
  }

  return order;
}

// --- Refinement: 2-opt + Or-opt with simulated-annealing acceptance -------

function randomInt(maxExclusive: number): number {
  return Math.floor(Math.random() * maxExclusive);
}

function apply2Opt(order: Track[], i: number, j: number): Track[] {
  const next = order.slice();
  let left = i + 1;
  let right = j;
  while (left < right) {
    const tmp = next[left];
    next[left] = next[right];
    next[right] = tmp;
    left++;
    right--;
  }
  return next;
}

function propose2Opt(order: Track[]): Track[] {
  const n = order.length;
  const maxEdge = n - 2;
  const i = randomInt(maxEdge - 1);
  const j = i + 2 + randomInt(maxEdge - i - 1);
  return apply2Opt(order, i, j);
}

function applyOrOpt(order: Track[], from: number, to: number): Track[] {
  const next = order.slice();
  const [node] = next.splice(from, 1);
  next.splice(to, 0, node);
  return next;
}

function proposeOrOpt(order: Track[]): Track[] {
  const n = order.length;
  const from = randomInt(n);
  const to = randomInt(n - 1);
  return applyOrOpt(order, from, to);
}

/**
 * Local search over the constructed tour. Runs a bounded number of proposed
 * 2-opt/Or-opt moves, accepting improving moves always and worsening moves
 * with a decaying (simulated-annealing) probability so the search can escape
 * local minima instead of stopping at the first no-improvement point. The
 * best sequence *seen* is returned, not necessarily the final annealed one.
 */
export function refineOrder(order: Track[], config: ScoringConfig): Track[] {
  const n = order.length;
  if (n < 4) return order.slice();

  let current = order.slice();
  let currentCost = sequenceCost(current, config);
  let best = current.slice();
  let bestCost = currentCost;

  const iterations = Math.min(config.maxIterations, n * 40);
  let temperature = Math.max(currentCost / n, 1);

  for (let iter = 0; iter < iterations; iter++) {
    temperature *= 0.998;

    const candidate = Math.random() < 0.5 ? propose2Opt(current) : proposeOrOpt(current);
    const candidateCost = sequenceCost(candidate, config);
    const delta = candidateCost - currentCost;

    const accept = delta < 0 || Math.random() < Math.exp(-delta / Math.max(temperature, 1e-6));
    if (!accept) continue;

    current = candidate;
    currentCost = candidateCost;

    if (currentCost < bestCost) {
      bestCost = currentCost;
      best = current.slice();
    }
  }

  return best;
}

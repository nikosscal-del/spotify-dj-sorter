/** A Camelot wheel position, e.g. "8A" (A minor) or "8B" (C major). */
export interface CamelotKey {
  number: number; // 1-12
  letter: 'A' | 'B'; // A = minor, B = major
}

export interface Track {
  id: string;
  name: string;
  artist: string;
  /** Index of this track in the playlist as it existed before reordering. */
  originalPosition: number;
  bpm: number | null;
  camelotKey: CamelotKey | null;
  /**
   * 0 (no usable metadata) to 1 (both bpm and key known). Tracks with low
   * confidence are still placed by the optimizer, just with weaker pull
   * toward any particular neighbor.
   */
  metadataConfidence: number;
}

export interface ScoringConfig {
  /** Cost per BPM of difference below the jump threshold. */
  bpmLinearWeight: number;
  /** BPM difference beyond which the quadratic jump penalty kicks in. */
  bpmJumpThreshold: number;
  /** Multiplier on the quadratic penalty for BPM differences past the threshold. */
  bpmJumpPenaltyWeight: number;
  /** Multiplier applied to the whole BPM cost when the transition moves down in tempo. */
  bpmDownwardMultiplier: number;
  /** Cost per step of circular Camelot-number distance (0-6). */
  keyNumberDistanceWeight: number;
  /** Flat cost added when the transition changes major/minor letter. */
  keyLetterMismatchWeight: number;
  /** Cost applied per transition when either side is missing bpm or key. */
  missingMetadataPenalty: number;
  /** Small weight nudging toward preserving original relative order on near-ties. */
  originalOrderWeight: number;
  /** Max playlist length in a full local-search neighborhood before falling back to a cheaper pass. */
  maxIterations: number;
}

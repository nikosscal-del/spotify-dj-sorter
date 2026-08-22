import type { CamelotKey } from './types';

// Pitch class 0-11 for C, C#/Db, D, ... B.
const PITCH_CLASS_NAMES: Record<string, number> = {
  c: 0,
  'c#': 1,
  db: 1,
  d: 2,
  'd#': 3,
  eb: 3,
  e: 4,
  f: 5,
  'f#': 6,
  gb: 6,
  g: 7,
  'g#': 8,
  ab: 8,
  a: 9,
  'a#': 10,
  bb: 10,
  b: 11,
};

// Camelot number for a major key rooted at pitch class `i`.
const MAJOR_CAMELOT_BY_PITCH_CLASS = [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1];
// Camelot number for a minor key rooted at pitch class `i`.
const MINOR_CAMELOT_BY_PITCH_CLASS = [5, 12, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10];

/**
 * Parses a standard key name (as returned by GetSongBPM's `key_of` field,
 * e.g. "Em", "C#", "Bb", "F#m", "A minor", "G major") into Camelot notation.
 * Returns null if the string doesn't look like a recognizable key.
 */
export function parseKeyToCamelot(raw: string | null | undefined): CamelotKey | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length === 0) return null;

  const rootMatch = trimmed.match(/^([a-g])(#|b|sharp|flat|s)?/);
  if (!rootMatch) return null;

  let root = rootMatch[1];
  const accidental = rootMatch[2];
  if (accidental === '#' || accidental === 'sharp' || accidental === 's') root += '#';
  else if (accidental === 'b' || accidental === 'flat') root += 'b';

  const pitchClass = PITCH_CLASS_NAMES[root];
  if (pitchClass === undefined) return null;

  // Whatever's left after the root+accidental determines major/minor, e.g.
  // "Bm" -> rest "m", "A minor" -> rest "minor", "G major"/"C" -> not minor.
  const rest = trimmed.slice(rootMatch[0].length).trim();
  const isMinor = /^(m|min|minor)$/.test(rest);

  const number = isMinor
    ? MINOR_CAMELOT_BY_PITCH_CLASS[pitchClass]
    : MAJOR_CAMELOT_BY_PITCH_CLASS[pitchClass];

  return { number, letter: isMinor ? 'A' : 'B' };
}

export function camelotToString(key: CamelotKey): string {
  return `${key.number}${key.letter}`;
}

/** Circular distance between two Camelot numbers, 0-6. */
export function camelotNumberDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 12;
  return Math.min(diff, 12 - diff);
}

/**
 * Harmonic transition cost between two keys. 0 = identical key (perfect).
 * Small = same number/different letter (relative major/minor) or adjacent
 * number/same letter. Large = distant number and different letter (e.g.
 * 1A -> 8B), matching the spec's examples of "extremely poor" transitions.
 */
export function keyTransitionCost(
  a: CamelotKey,
  b: CamelotKey,
  weights: { keyNumberDistanceWeight: number; keyLetterMismatchWeight: number },
): number {
  const distance = camelotNumberDistance(a.number, b.number);
  const letterMismatch = a.letter !== b.letter;

  // Relative major/minor (same number, different letter) is a well-established
  // compatible mix, so it shouldn't cost as much as a same-distance jump that
  // *also* changes letter. Only charge the full letter-mismatch weight when
  // it's paired with actual numeric movement.
  const letterCost = letterMismatch ? weights.keyLetterMismatchWeight * (distance === 0 ? 0.3 : 1) : 0;

  return weights.keyNumberDistanceWeight * Math.pow(distance, 1.5) + letterCost;
}

import type { CamelotKey, Track } from '../types';

let counter = 0;

export function key(number: number, letter: 'A' | 'B'): CamelotKey {
  return { number, letter };
}

export function makeTrack(overrides: Partial<Track> = {}): Track {
  counter += 1;
  return {
    id: overrides.id ?? `track-${counter}`,
    name: overrides.name ?? `Track ${counter}`,
    artist: overrides.artist ?? `Artist ${counter}`,
    originalPosition: overrides.originalPosition ?? counter,
    bpm: overrides.bpm ?? null,
    camelotKey: overrides.camelotKey ?? null,
    metadataConfidence: overrides.metadataConfidence ?? (overrides.bpm && overrides.camelotKey ? 1 : 0),
  };
}

/**
 * The exact "Playlist A" example from the spec, in its original order:
 * 100/8A, 102/9A, 104/10A, 106/10B, 155/2B, 120/4A. Designed to expose bad
 * ordering decisions: a smooth BPM ramp for the first four tracks, then a
 * huge jump to 155 BPM on an incompatible key, then a mid-range outlier.
 */
export function playlistA(): Track[] {
  return [
    makeTrack({ id: 'a1', name: 'Opener', originalPosition: 0, bpm: 100, camelotKey: key(8, 'A') }),
    makeTrack({ id: 'a2', name: 'Build 1', originalPosition: 1, bpm: 102, camelotKey: key(9, 'A') }),
    makeTrack({ id: 'a3', name: 'Build 2', originalPosition: 2, bpm: 104, camelotKey: key(10, 'A') }),
    makeTrack({ id: 'a4', name: 'Build 3', originalPosition: 3, bpm: 106, camelotKey: key(10, 'B') }),
    makeTrack({ id: 'a5', name: 'Outlier Fast', originalPosition: 4, bpm: 155, camelotKey: key(2, 'B') }),
    makeTrack({ id: 'a6', name: 'Outlier Mid', originalPosition: 5, bpm: 120, camelotKey: key(4, 'A') }),
  ];
}

/**
 * Five tracks packed into a narrow 118-126 BPM band (so BPM cost stays small
 * under *any* ordering) but with keys scrambled so that sorting purely by
 * BPM chains together three badly-incompatible key jumps in a row. A
 * harmony-aware reorder can eliminate almost all of that key cost while
 * barely touching BPM cost, so total cost should drop sharply versus a
 * naive BPM sort - this is the case that actually isolates "harmony-aware"
 * from "BPM-aware" behavior, since playlistA's single huge outlier makes
 * BPM cost dominate almost any arrangement.
 */
export function harmonyBeatsNaiveBpmSort(): Track[] {
  return [
    makeTrack({ id: 'h1', name: 'One', originalPosition: 0, bpm: 118, camelotKey: key(1, 'A') }),
    makeTrack({ id: 'h2', name: 'Two', originalPosition: 1, bpm: 120, camelotKey: key(7, 'B') }),
    makeTrack({ id: 'h3', name: 'Three', originalPosition: 2, bpm: 122, camelotKey: key(2, 'A') }),
    makeTrack({ id: 'h4', name: 'Four', originalPosition: 3, bpm: 124, camelotKey: key(9, 'B') }),
    makeTrack({ id: 'h5', name: 'Five', originalPosition: 4, bpm: 126, camelotKey: key(8, 'B') }),
  ];
}

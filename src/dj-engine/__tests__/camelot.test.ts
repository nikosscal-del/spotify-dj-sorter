import { describe, expect, it } from 'vitest';
import { camelotNumberDistance, camelotToString, keyTransitionCost, parseKeyToCamelot } from '../camelot';
import { DEFAULT_SCORING_CONFIG } from '../scoringConfig';

describe('parseKeyToCamelot', () => {
  it('parses natural major keys', () => {
    expect(parseKeyToCamelot('C')).toEqual({ number: 8, letter: 'B' });
    expect(parseKeyToCamelot('G')).toEqual({ number: 9, letter: 'B' });
  });

  it('parses minor keys with an "m" suffix', () => {
    expect(parseKeyToCamelot('Em')).toEqual({ number: 9, letter: 'A' });
    expect(parseKeyToCamelot('Am')).toEqual({ number: 8, letter: 'A' });
  });

  it('parses sharps and flats', () => {
    expect(parseKeyToCamelot('F#m')).toEqual({ number: 11, letter: 'A' });
    expect(parseKeyToCamelot('Bb')).toEqual({ number: 6, letter: 'B' });
    expect(parseKeyToCamelot('C#')).toEqual({ number: 3, letter: 'B' });
  });

  it('returns null for unrecognizable input', () => {
    expect(parseKeyToCamelot('')).toBeNull();
    expect(parseKeyToCamelot(null)).toBeNull();
    expect(parseKeyToCamelot('not a key')).toBeNull();
  });

  it('relative major/minor pairs share a Camelot number', () => {
    const major = parseKeyToCamelot('C')!;
    const minor = parseKeyToCamelot('Am')!;
    expect(major.number).toBe(minor.number);
    expect(major.letter).not.toBe(minor.letter);
  });
});

describe('camelotToString', () => {
  it('formats number+letter', () => {
    expect(camelotToString({ number: 8, letter: 'A' })).toBe('8A');
  });
});

describe('camelotNumberDistance', () => {
  it('is 0 for identical numbers', () => {
    expect(camelotNumberDistance(8, 8)).toBe(0);
  });

  it('is 1 for adjacent numbers', () => {
    expect(camelotNumberDistance(8, 9)).toBe(1);
    expect(camelotNumberDistance(9, 8)).toBe(1);
  });

  it('wraps around the 12-position wheel', () => {
    expect(camelotNumberDistance(1, 12)).toBe(1);
    expect(camelotNumberDistance(1, 8)).toBe(5);
  });
});

describe('keyTransitionCost (spec worked examples)', () => {
  const weights = DEFAULT_SCORING_CONFIG;

  it('scores 8A -> 8A (identical) as the best possible transition', () => {
    const cost = keyTransitionCost({ number: 8, letter: 'A' }, { number: 8, letter: 'A' }, weights);
    expect(cost).toBe(0);
  });

  it('scores 8A -> 9A, 8A -> 7A, and 8A -> 8B as good transitions', () => {
    const a = { number: 8, letter: 'A' as const };
    const good9A = keyTransitionCost(a, { number: 9, letter: 'A' }, weights);
    const good7A = keyTransitionCost(a, { number: 7, letter: 'A' }, weights);
    const good8B = keyTransitionCost(a, { number: 8, letter: 'B' }, weights);

    for (const cost of [good9A, good7A, good8B]) {
      expect(cost).toBeGreaterThan(0);
      expect(cost).toBeLessThan(10);
    }
  });

  it('scores 1A -> 8B as a dramatically worse transition than any of the good ones', () => {
    const bad = keyTransitionCost({ number: 1, letter: 'A' }, { number: 8, letter: 'B' }, weights);
    const good = keyTransitionCost({ number: 8, letter: 'A' }, { number: 9, letter: 'A' }, weights);
    expect(bad).toBeGreaterThan(good * 5);
  });

  it('scores 9A -> 2B (spec\'s "Transition B") as extremely poor', () => {
    const bad = keyTransitionCost({ number: 9, letter: 'A' }, { number: 2, letter: 'B' }, weights);
    const good = keyTransitionCost({ number: 8, letter: 'A' }, { number: 9, letter: 'A' }, weights);
    expect(bad).toBeGreaterThan(good * 5);
  });
});

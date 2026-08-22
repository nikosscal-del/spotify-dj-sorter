import { fetch } from '@tauri-apps/plugin-http';
import { parseKeyToCamelot } from '../dj-engine/camelot';
import type { CamelotKey } from '../dj-engine/types';

// Spotify's own audio-features/audio-analysis endpoints (which used to
// provide BPM/key) are no longer available to individual-developer apps
// (deprecated for anyone not already in Extended Quota Mode before Nov 27
// 2024; Extended Quota Mode itself now requires a 250k-MAU org). GetSongBPM
// is a legitimate, free, unauthenticated-by-OAuth third-party source for
// this data. Matches are by artist+title text, not Spotify ID, so this is
// inherently fuzzy - results are validated with a similarity score and
// anything below threshold is treated as "no match" rather than trusted.
//
// Per GetSongBPM's API terms, a visible attribution link back to
// getsongbpm.com is required wherever this data is shown - see the credit
// line in SettingsPanel/AnalysisSummary.

const API_BASE = 'https://api.getsongbpm.com';
const MATCH_THRESHOLD = 0.5;

export interface TrackMetadataResult {
  bpm: number | null;
  camelotKey: CamelotKey | null;
  matched: boolean;
}

export interface AnalysisProgress {
  completed: number;
  total: number;
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(feat\.?[^)]*\)/g, ' ')
    .replace(/\bfeat\.?.*/g, ' ')
    .replace(/-\s*remaster(ed)?.*/gi, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenSimilarity(a: string, b: string): number {
  const tokensA = new Set(normalize(a).split(' ').filter(Boolean));
  const tokensB = new Set(normalize(b).split(' ').filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const token of tokensA) if (tokensB.has(token)) intersection++;
  const union = new Set([...tokensA, ...tokensB]).size;
  return union === 0 ? 0 : intersection / union;
}

const cache = new Map<string, TrackMetadataResult>();

function cacheKey(artist: string, title: string): string {
  return `${normalize(artist)}::${normalize(title)}`;
}

interface RawSearchResult {
  title?: string;
  tempo?: string | number;
  key_of?: string;
  artist?: { name?: string } | string;
}

interface RawSearchResponse {
  search?: RawSearchResult[];
  error?: string;
}

function artistName(artist: RawSearchResult['artist']): string {
  if (!artist) return '';
  return typeof artist === 'string' ? artist : (artist.name ?? '');
}

async function performLookup(apiKey: string, artist: string, title: string): Promise<TrackMetadataResult> {
  const lookup = `song:${title} artist:${artist}`;
  const url = `${API_BASE}/search/?api_key=${encodeURIComponent(apiKey)}&type=both&lookup=${encodeURIComponent(lookup)}`;

  try {
    const response = await fetch(url);
    if (!response.ok) return { bpm: null, camelotKey: null, matched: false };

    const data = (await response.json()) as RawSearchResponse;
    const candidates = data.search ?? [];

    let best: RawSearchResult | null = null;
    let bestScore = 0;
    for (const candidate of candidates) {
      const titleScore = tokenSimilarity(candidate.title ?? '', title);
      const artistScore = tokenSimilarity(artistName(candidate.artist), artist);
      const score = titleScore * 0.6 + artistScore * 0.4;
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }

    if (!best || bestScore < MATCH_THRESHOLD) return { bpm: null, camelotKey: null, matched: false };

    const bpm = best.tempo !== undefined ? Number(best.tempo) : NaN;
    const camelotKey = parseKeyToCamelot(best.key_of ?? null);

    return {
      bpm: Number.isFinite(bpm) ? bpm : null,
      camelotKey,
      matched: true,
    };
  } catch {
    // Network error, malformed response, etc. - never let a single lookup
    // failure take down the whole analysis.
    return { bpm: null, camelotKey: null, matched: false };
  }
}

export async function lookupTrackMetadata(apiKey: string, artist: string, title: string): Promise<TrackMetadataResult> {
  const key = cacheKey(artist, title);
  const cached = cache.get(key);
  if (cached) return cached;

  const result = await performLookup(apiKey, artist, title);
  cache.set(key, result);
  return result;
}

/** Looks up metadata for a whole playlist with bounded concurrency and progress reporting. */
export async function lookupPlaylistMetadata(
  apiKey: string,
  tracks: Array<{ artist: string; name: string }>,
  onProgress?: (progress: AnalysisProgress) => void,
  concurrency = 4,
): Promise<TrackMetadataResult[]> {
  const results: TrackMetadataResult[] = new Array(tracks.length);
  let nextIndex = 0;
  let completed = 0;

  async function worker(): Promise<void> {
    for (;;) {
      const i = nextIndex++;
      if (i >= tracks.length) return;
      results[i] = await lookupTrackMetadata(apiKey, tracks[i].artist, tracks[i].name);
      completed++;
      onProgress?.({ completed, total: tracks.length });
    }
  }

  const workerCount = Math.max(1, Math.min(concurrency, tracks.length));
  await Promise.all(Array.from({ length: workerCount }, worker));
  return results;
}

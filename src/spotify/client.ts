import { fetch } from '@tauri-apps/plugin-http';
import { getAccessToken } from './auth';
import type { SpotifyPlaylistContents, SpotifyPlaylistSummary, SpotifyPlaylistTrack } from './types';

const API_BASE = 'https://api.spotify.com/v1';
const MAX_RATE_LIMIT_RETRIES = 3;
// Replace-mode PUT (uris array) atomically overwrites the whole playlist, so
// it's only safe for a single call - above this size we must use positional
// move operations instead (see applyPlaylistOrder).
const REPLACE_MODE_TRACK_LIMIT = 100;

async function spotifyRequest(clientId: string, path: string, init: RequestInit = {}): Promise<Response> {
  const token = await getAccessToken(clientId);
  const url = path.startsWith('http') ? path : `${API_BASE}${path}`;

  for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt++) {
    const response = await fetch(url, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
    });

    if (response.status === 429 && attempt < MAX_RATE_LIMIT_RETRIES) {
      const retryAfter = Number(response.headers.get('Retry-After') ?? '1');
      await new Promise((resolve) => setTimeout(resolve, Math.max(1, retryAfter) * 1000));
      continue;
    }

    return response;
  }

  throw new Error('Spotify API rate limit exceeded - please try again shortly.');
}

async function spotifyRequestJson<T>(clientId: string, path: string, init?: RequestInit): Promise<T> {
  const response = await spotifyRequest(clientId, path, init);
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Spotify API request failed (${response.status} on ${path}): ${text}`);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

interface RawPlaylistsPage {
  items: Array<{
    id: string;
    name: string;
    tracks: { total: number };
    owner: { id: string; display_name: string | null };
    snapshot_id: string;
    collaborative: boolean;
    images: Array<{ url: string }> | null;
  } | null>;
  next: string | null;
}

export async function getUserPlaylists(clientId: string, currentUserId: string): Promise<SpotifyPlaylistSummary[]> {
  const result: SpotifyPlaylistSummary[] = [];
  let path: string | null = '/me/playlists?limit=50';

  while (path) {
    const page: RawPlaylistsPage = await spotifyRequestJson<RawPlaylistsPage>(clientId, path);
    for (const p of page.items) {
      if (!p) continue;
      result.push({
        id: p.id,
        name: p.name,
        trackCount: p.tracks.total,
        ownerId: p.owner.id,
        ownerDisplayName: p.owner.display_name,
        snapshotId: p.snapshot_id,
        isOwnedByCurrentUser: p.owner.id === currentUserId,
        collaborative: p.collaborative,
        imageUrl: p.images && p.images.length > 0 ? p.images[0].url : null,
      });
    }
    path = page.next;
  }

  return result;
}

interface RawPlaylistItemsPage {
  items: Array<{
    track: {
      id: string | null;
      uri: string;
      name: string;
      artists: Array<{ name: string }>;
      is_local?: boolean;
    } | null;
  }>;
  next: string | null;
}

export async function getPlaylistItems(clientId: string, playlistId: string): Promise<SpotifyPlaylistContents> {
  const meta = await spotifyRequestJson<{ snapshot_id: string }>(
    clientId,
    `/playlists/${playlistId}?fields=snapshot_id`,
  );

  const tracks: SpotifyPlaylistTrack[] = [];
  let path: string | null =
    `/playlists/${playlistId}/items?limit=100&additional_types=track` +
    `&fields=items(track(id,uri,name,artists(name),is_local)),next`;
  let position = 0;

  while (path) {
    const page: RawPlaylistItemsPage = await spotifyRequestJson<RawPlaylistItemsPage>(clientId, path);
    for (const item of page.items) {
      const track = item.track;
      // Removed/unavailable items come back as null; skip but keep counting
      // position so later items still line up with their real Spotify index.
      if (track) {
        tracks.push({
          id: track.id,
          uri: track.uri,
          name: track.name,
          artist: track.artists.map((a) => a.name).join(', '),
          positionInPlaylist: position,
        });
      }
      position++;
    }
    path = page.next;
  }

  return { snapshotId: meta.snapshot_id, tracks };
}

/**
 * Writes a new track order back to Spotify, preserving every track and
 * changing only their order. Never touches track metadata, playlist name,
 * or playlist membership - `currentOrder` and `targetOrder` must contain
 * exactly the same set of items (by `positionInPlaylist`, which stays
 * stable and unique even if the playlist contains duplicate songs).
 */
export async function applyPlaylistOrder(
  clientId: string,
  playlistId: string,
  currentSnapshotId: string,
  currentOrder: SpotifyPlaylistTrack[],
  targetOrder: SpotifyPlaylistTrack[],
): Promise<void> {
  if (targetOrder.length !== currentOrder.length) {
    throw new Error('Track count changed since analysis - please re-analyze the playlist before applying.');
  }

  if (targetOrder.length <= REPLACE_MODE_TRACK_LIMIT) {
    await spotifyRequestJson(clientId, `/playlists/${playlistId}/items`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uris: targetOrder.map((t) => t.uri) }),
    });
    return;
  }

  // Positional move-based reorder: walk target position 0..n-1, and for
  // whichever position doesn't already hold the right track, move that
  // track into place with a single range_start/insert_before call. Chain
  // the returned snapshot_id through each call as required by the API.
  let snapshotId = currentSnapshotId;
  const working = currentOrder.map((t) => t.positionInPlaylist);
  const wanted = targetOrder.map((t) => t.positionInPlaylist);

  for (let targetIndex = 0; targetIndex < wanted.length; targetIndex++) {
    if (working[targetIndex] === wanted[targetIndex]) continue;

    const currentIndex = working.indexOf(wanted[targetIndex], targetIndex);
    if (currentIndex === -1) {
      throw new Error('Playlist changed unexpectedly during reorder - please re-analyze and try again.');
    }

    const result = await spotifyRequestJson<{ snapshot_id: string }>(clientId, `/playlists/${playlistId}/items`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        range_start: currentIndex,
        insert_before: targetIndex,
        range_length: 1,
        snapshot_id: snapshotId,
      }),
    });
    snapshotId = result.snapshot_id;

    const [moved] = working.splice(currentIndex, 1);
    working.splice(targetIndex, 0, moved);
  }
}

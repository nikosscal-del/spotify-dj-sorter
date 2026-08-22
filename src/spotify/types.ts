export interface SpotifyUser {
  id: string;
  displayName: string | null;
  email: string | null;
}

export interface SpotifyPlaylistSummary {
  id: string;
  name: string;
  trackCount: number;
  ownerId: string;
  ownerDisplayName: string | null;
  snapshotId: string;
  isOwnedByCurrentUser: boolean;
  collaborative: boolean;
  imageUrl: string | null;
}

export interface SpotifyPlaylistTrack {
  /** Spotify track id. Null for local files, which we can't reorder reliably. */
  id: string | null;
  uri: string;
  name: string;
  artist: string;
  /** Index of this item within the playlist as read from Spotify. */
  positionInPlaylist: number;
}

export interface SpotifyPlaylistContents {
  snapshotId: string;
  tracks: SpotifyPlaylistTrack[];
}

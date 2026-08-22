// Non-sensitive config: a Spotify Client ID is a public identifier (required
// by the OAuth spec to be embedded in native/public clients) and a free-tier
// GetSongBPM key is low-stakes if leaked. Neither needs OS-keychain-grade
// protection, so they live in localStorage - editable from Settings, with an
// optional .env-based default for local development. Never committed: see
// .env.example / .gitignore.

const CLIENT_ID_STORAGE_KEY = 'spotify-dj-sorter.spotify-client-id';
const GETSONGBPM_KEY_STORAGE_KEY = 'spotify-dj-sorter.getsongbpm-api-key';

export const SPOTIFY_REDIRECT_PORT = 41414;
export const SPOTIFY_REDIRECT_URI = `http://127.0.0.1:${SPOTIFY_REDIRECT_PORT}/callback`;

export function getSpotifyClientId(): string {
  return localStorage.getItem(CLIENT_ID_STORAGE_KEY) ?? import.meta.env.VITE_SPOTIFY_CLIENT_ID ?? '';
}

export function setSpotifyClientId(value: string): void {
  localStorage.setItem(CLIENT_ID_STORAGE_KEY, value.trim());
}

export function getGetSongBpmApiKey(): string {
  return localStorage.getItem(GETSONGBPM_KEY_STORAGE_KEY) ?? import.meta.env.VITE_GETSONGBPM_API_KEY ?? '';
}

export function setGetSongBpmApiKey(value: string): void {
  localStorage.setItem(GETSONGBPM_KEY_STORAGE_KEY, value.trim());
}

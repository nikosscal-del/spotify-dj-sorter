import { cancel, onUrl, start } from '@fabianlars/tauri-plugin-oauth';
import { fetch } from '@tauri-apps/plugin-http';
import { openUrl } from '@tauri-apps/plugin-opener';
import { SPOTIFY_REDIRECT_PORT, SPOTIFY_REDIRECT_URI } from './config';
import type { SpotifyUser } from './types';
import { clearRefreshToken, loadRefreshToken, saveRefreshToken } from './vault';

const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const LOGIN_TIMEOUT_MS = 5 * 60 * 1000;

const SCOPES = [
  'user-read-private',
  'user-read-email',
  'playlist-read-private',
  'playlist-read-collaborative',
  'playlist-modify-public',
  'playlist-modify-private',
].join(' ');

interface Session {
  accessToken: string;
  expiresAt: number; // epoch ms
}

let session: Session | null = null;

export class NotAuthenticatedError extends Error {
  constructor() {
    super('Not connected to Spotify.');
    this.name = 'NotAuthenticatedError';
  }
}

function base64UrlEncode(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let str = '';
  for (const byte of arr) str += String.fromCharCode(byte);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateCodeVerifier(): string {
  const bytes = new Uint8Array(64);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function generateCodeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64UrlEncode(digest);
}

function randomState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

interface TokenResponse {
  access_token: string;
  token_type: string;
  scope: string;
  expires_in: number;
  refresh_token?: string;
}

async function exchangeToken(body: URLSearchParams): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Spotify token request failed (${response.status}): ${text}`);
  }

  return (await response.json()) as TokenResponse;
}

function applyTokenResponse(tokens: TokenResponse): void {
  session = {
    accessToken: tokens.access_token,
    // Refresh a little early to avoid racing expiry mid-request.
    expiresAt: Date.now() + (tokens.expires_in - 60) * 1000,
  };
}

/**
 * Runs the full interactive Authorization Code + PKCE flow: opens the
 * system browser, captures the redirect on a local loopback server, and
 * exchanges the code for tokens. Requires a Client ID the user has already
 * registered at developer.spotify.com/dashboard with
 * `http://127.0.0.1:41414/callback` as an allowed redirect URI.
 */
export async function login(clientId: string): Promise<SpotifyUser> {
  if (!clientId) throw new Error('A Spotify Client ID is required. Add one in Settings.');

  const verifier = generateCodeVerifier();
  const challenge = await generateCodeChallenge(verifier);
  const state = randomState();

  const port = await start({ ports: [SPOTIFY_REDIRECT_PORT] });

  const redirectUrl = await new Promise<string>((resolve, reject) => {
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      unlistenPromise.then((unlisten) => unlisten());
      cancel(port).catch(() => {});
      reject(new Error('Timed out waiting for Spotify login. Please try again.'));
    }, LOGIN_TIMEOUT_MS);

    const unlistenPromise = onUrl((url) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      unlistenPromise.then((unlisten) => unlisten());
      cancel(port).catch(() => {});
      resolve(url);
    });

    // Only open the browser once the loopback listener is guaranteed to be
    // attached, so we can't miss the redirect.
    unlistenPromise
      .then(() => openAuthorizeUrl(clientId, challenge, state))
      .catch((err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        cancel(port).catch(() => {});
        reject(err instanceof Error ? err : new Error(String(err)));
      });
  });

  const callbackParams = new URL(redirectUrl).searchParams;
  const error = callbackParams.get('error');
  if (error) throw new Error(`Spotify authorization was denied: ${error}`);

  const returnedState = callbackParams.get('state');
  if (returnedState !== state) throw new Error('Spotify login state mismatch - please try again.');

  const code = callbackParams.get('code');
  if (!code) throw new Error('Spotify did not return an authorization code.');

  const tokens = await exchangeToken(
    new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: SPOTIFY_REDIRECT_URI,
      client_id: clientId,
      code_verifier: verifier,
    }),
  );

  applyTokenResponse(tokens);
  if (tokens.refresh_token) await saveRefreshToken(tokens.refresh_token);

  return fetchCurrentUser();
}

async function openAuthorizeUrl(clientId: string, challenge: string, state: string): Promise<void> {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', SPOTIFY_REDIRECT_URI);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('scope', SCOPES);
  url.searchParams.set('state', state);
  await openUrl(url.toString());
}

async function refresh(clientId: string): Promise<void> {
  const refreshToken = await loadRefreshToken();
  if (!refreshToken) throw new NotAuthenticatedError();

  const tokens = await exchangeToken(
    new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
    }),
  );

  applyTokenResponse(tokens);
  // Spotify may rotate the refresh token on use; persist the new one if given.
  if (tokens.refresh_token) await saveRefreshToken(tokens.refresh_token);
}

/** Returns a currently-valid access token, refreshing silently if needed. */
export async function getAccessToken(clientId: string): Promise<string> {
  if (session && session.expiresAt > Date.now()) return session.accessToken;
  await refresh(clientId);
  if (!session) throw new NotAuthenticatedError();
  return session.accessToken;
}

/** Attempts a silent login using a previously stored refresh token (app startup). */
export async function restoreSession(clientId: string): Promise<SpotifyUser | null> {
  try {
    const refreshToken = await loadRefreshToken();
    if (!refreshToken || !clientId) return null;
    await refresh(clientId);
    return await fetchCurrentUser();
  } catch {
    return null;
  }
}

export async function logout(): Promise<void> {
  session = null;
  await clearRefreshToken();
}

async function fetchCurrentUser(): Promise<SpotifyUser> {
  if (!session) throw new NotAuthenticatedError();
  const response = await fetch('https://api.spotify.com/v1/me', {
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });
  if (!response.ok) throw new Error(`Failed to load Spotify profile (${response.status})`);
  const data = (await response.json()) as { id: string; display_name: string | null; email: string | null };
  return { id: data.id, displayName: data.display_name, email: data.email };
}

import { invoke } from '@tauri-apps/api/core';
import { appDataDir, join } from '@tauri-apps/api/path';
import { Client, Stronghold } from '@tauri-apps/plugin-stronghold';

// Encrypted-at-rest storage for the one genuinely sensitive secret this app
// holds: the Spotify OAuth refresh token. The vault's own unlock password is
// a random per-machine value kept in the OS credential store (see
// get_or_create_vault_password in src-tauri/src/lib.rs) - it never appears
// in source, config files, or this app's own storage in plaintext.

const CLIENT_NAME = 'spotify-dj-sorter';
const REFRESH_TOKEN_KEY = 'spotify_refresh_token';

let cached: { stronghold: Stronghold; client: Client } | null = null;

async function getVault(): Promise<{ stronghold: Stronghold; client: Client }> {
  if (cached) return cached;

  const password = await invoke<string>('get_or_create_vault_password');
  const vaultPath = await join(await appDataDir(), 'vault.hold');
  const stronghold = await Stronghold.load(vaultPath, password);

  let client: Client;
  try {
    client = await stronghold.loadClient(CLIENT_NAME);
  } catch {
    client = await stronghold.createClient(CLIENT_NAME);
  }

  cached = { stronghold, client };
  return cached;
}

export async function saveRefreshToken(token: string): Promise<void> {
  const { stronghold, client } = await getVault();
  const store = client.getStore();
  await store.insert(REFRESH_TOKEN_KEY, Array.from(new TextEncoder().encode(token)));
  await stronghold.save();
}

export async function loadRefreshToken(): Promise<string | null> {
  const { client } = await getVault();
  const store = client.getStore();
  const raw = await store.get(REFRESH_TOKEN_KEY);
  if (!raw) return null;
  return new TextDecoder().decode(new Uint8Array(raw));
}

export async function clearRefreshToken(): Promise<void> {
  const { stronghold, client } = await getVault();
  const store = client.getStore();
  await store.remove(REFRESH_TOKEN_KEY);
  await stronghold.save();
}

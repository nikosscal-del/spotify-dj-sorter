# Spotify DJ Playlist Sorter

A desktop app that reorders an existing Spotify playlist into a DJ-style set:
BPM ramps gradually, keys transition harmonically (Camelot wheel), and the
whole sequence is optimized as one path rather than sorted by any single
field. Nothing is written back to Spotify until you explicitly apply it.

## Why this needs two accounts, not one

Spotify's Web API no longer exposes BPM/key/mode (`audio-features`,
`audio-analysis`) to individual-developer apps - see the "Why two API keys"
section below. This app uses Spotify for everything playlist-related
(auth, reading, reordering) and a free third-party service, GetSongBPM, for
tempo/key data. Both are free and take a couple of minutes to set up.

## Setup

### 1. Rust toolchain

Tauri needs Rust. If you don't have it: https://www.rust-lang.org/tools/install
(on Windows this also needs the "Desktop development with C++" workload from
Visual Studio Build Tools).

### 2. Install dependencies

```bash
npm install
```

### 3. Create a Spotify app

1. Go to https://developer.spotify.com/dashboard and create an app (free,
   instant).
2. Add `http://127.0.0.1:41414/callback` as a Redirect URI in the app's
   settings.
3. Copy the **Client ID** (no client secret is needed - this app uses
   Authorization Code + PKCE, the correct flow for a native desktop app).

### 4. Get a GetSongBPM API key

Sign up at https://getsongbpm.com/api for a free key. This is what supplies
BPM and musical key data (see below for why).

### 5. Configure

Either copy `.env.example` to `.env` and fill in both values, or just paste
them into the app's **Settings** panel the first time you run it - both work,
and Settings always wins if both are set. Neither value is committed to git.

### 6. Run

```bash
npm run tauri dev
```

## Why two API keys (Spotify's BPM/key data is gone)

As of this writing, Spotify's `audio-features` and `audio-analysis`
endpoints - the only official source of BPM/key/mode - are deprecated for any
app that wasn't already in Extended Quota Mode before November 27, 2024.
Extended Quota Mode itself now requires an organization with 250k+ monthly
active users to even apply, which rules it out for an individual/hobby app.
The BPM/Key columns visible in the Spotify desktop client's "Mix" view come
from a private, first-party-only endpoint; reverse-engineering that would
violate Spotify's terms, so this app doesn't do that.

Instead, BPM and key come from [GetSongBPM.com](https://getsongbpm.com)'s
free public API, matched by artist + title (not Spotify track ID). Matches
are validated with a similarity score, so a wrong search result becomes a
graceful "no match" rather than a wrong BPM. Some tracks won't match - the
app surfaces exactly which ones and still places them sensibly rather than
breaking the whole ordering. Attribution to GetSongBPM.com is shown in the
UI per its terms.

Everything else (auth, reading your playlists, and writing the new order
back) uses only Spotify's currently-supported, officially-documented
endpoints - see `src/spotify/`.

## Project layout

- `src/dj-engine/` - the ordering algorithm itself: BPM/key cost model,
  cheapest-insertion construction + 2-opt/Or-opt refinement with simulated
  annealing. Pure TypeScript, no Spotify/Tauri/React dependency, fully
  covered by `npm test` (Vitest) using synthetic playlists - no Spotify
  account needed to run or modify the algorithm.
- `src/spotify/` - OAuth (PKCE), API client (playlists, reorder), and the
  encrypted token vault.
- `src/metadata/` - the GetSongBPM client and artist/title matching.
- `src/components/`, `src/App.tsx` - the UI, which only calls into the
  modules above; it holds no scoring or API logic itself.
- `src-tauri/` - the native shell: OAuth loopback listener, encrypted
  Stronghold vault for the refresh token, and the HTTP allowlist.

## Testing

```bash
npm test
```

Runs the full `dj-engine` suite: Camelot compatibility scoring against the
spec's worked examples, BPM cost behavior (small diffs cheap, big jumps
punished quadratically, small downward moves allowed when they buy a much
better key transition), and end-to-end optimizer tests on synthetic
playlists proving it beats both the original order and a naive BPM sort,
never drops or duplicates a track, and doesn't crash on missing metadata.

## Security notes

- No Spotify password is ever seen by this app (OAuth only).
- The Spotify refresh token is the only genuinely sensitive secret; it's
  stored in an encrypted Stronghold vault, unlocked by a random per-machine
  password kept in the OS credential store - never in plaintext.
- Client ID and GetSongBPM key are low-sensitivity and stored locally
  (not committed); see `.gitignore` / `.env.example`.

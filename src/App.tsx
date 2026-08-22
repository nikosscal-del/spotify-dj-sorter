import { useEffect, useState } from 'react';
import './App.css';
import { AnalysisSummary } from './components/AnalysisSummary';
import { ApplyDialog } from './components/ApplyDialog';
import { ConnectPanel } from './components/ConnectPanel';
import { OrderPreview } from './components/OrderPreview';
import { PlaylistPicker } from './components/PlaylistPicker';
import { SettingsPanel } from './components/SettingsPanel';
import { optimizeOrder, type OptimizeResult } from './dj-engine';
import type { Track } from './dj-engine/types';
import { lookupPlaylistMetadata, type AnalysisProgress } from './metadata/getSongBpm';
import { login, logout, restoreSession, NotAuthenticatedError } from './spotify/auth';
import { applyPlaylistOrder, getPlaylistItems, getUserPlaylists } from './spotify/client';
import { getGetSongBpmApiKey, getSpotifyClientId, setGetSongBpmApiKey, setSpotifyClientId } from './spotify/config';
import type { SpotifyPlaylistSummary, SpotifyPlaylistTrack, SpotifyUser } from './spotify/types';

type Status = 'idle' | 'loading' | 'done' | 'error';

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function App() {
  const [clientId, setClientId] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showSettings, setShowSettings] = useState(false);

  const [user, setUser] = useState<SpotifyUser | null>(null);
  const [authStatus, setAuthStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [authError, setAuthError] = useState<string | null>(null);

  const [playlists, setPlaylists] = useState<SpotifyPlaylistSummary[]>([]);
  const [playlistsLoading, setPlaylistsLoading] = useState(false);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);

  const [analysisStatus, setAnalysisStatus] = useState<Status>('idle');
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisProgress, setAnalysisProgress] = useState<AnalysisProgress | null>(null);
  const [spotifyTracks, setSpotifyTracks] = useState<SpotifyPlaylistTrack[]>([]);
  const [spotifySnapshotId, setSpotifySnapshotId] = useState<string | null>(null);
  const [engineTracks, setEngineTracks] = useState<Track[]>([]);

  const [djResult, setDjResult] = useState<OptimizeResult | null>(null);

  const [showApplyDialog, setShowApplyDialog] = useState(false);
  const [applyStatus, setApplyStatus] = useState<Status>('idle');
  const [applyError, setApplyError] = useState<string | null>(null);

  useEffect(() => {
    const storedClientId = getSpotifyClientId();
    const storedApiKey = getGetSongBpmApiKey();
    setClientId(storedClientId);
    setApiKey(storedApiKey);
    setShowSettings(!storedClientId || !storedApiKey);

    if (storedClientId) {
      restoreSession(storedClientId).then((restoredUser) => {
        if (restoredUser) {
          setUser(restoredUser);
          setAuthStatus('connected');
          void loadPlaylists(storedClientId, restoredUser.id);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadPlaylists(currentClientId: string, userId: string) {
    setPlaylistsLoading(true);
    try {
      const list = await getUserPlaylists(currentClientId, userId);
      setPlaylists(list);
    } catch (err) {
      setAuthError(errorMessage(err));
    } finally {
      setPlaylistsLoading(false);
    }
  }

  async function handleConnect() {
    setAuthStatus('connecting');
    setAuthError(null);
    try {
      const connectedUser = await login(clientId);
      setUser(connectedUser);
      setAuthStatus('connected');
      await loadPlaylists(clientId, connectedUser.id);
    } catch (err) {
      setAuthStatus('error');
      setAuthError(errorMessage(err));
    }
  }

  async function handleDisconnect() {
    await logout();
    setUser(null);
    setAuthStatus('idle');
    setPlaylists([]);
    resetPlaylistState();
  }

  function resetPlaylistState() {
    setSelectedPlaylistId(null);
    setAnalysisStatus('idle');
    setAnalysisError(null);
    setAnalysisProgress(null);
    setSpotifyTracks([]);
    setSpotifySnapshotId(null);
    setEngineTracks([]);
    setDjResult(null);
    setApplyStatus('idle');
    setApplyError(null);
  }

  function handleSelectPlaylist(id: string) {
    setSelectedPlaylistId(id);
    setAnalysisStatus('idle');
    setAnalysisError(null);
    setAnalysisProgress(null);
    setDjResult(null);
    setApplyStatus('idle');
    setApplyError(null);
  }

  async function handleAnalyze() {
    if (!selectedPlaylistId) return;
    setAnalysisStatus('loading');
    setAnalysisError(null);
    setAnalysisProgress(null);
    setDjResult(null);

    try {
      const contents = await getPlaylistItems(clientId, selectedPlaylistId);
      setSpotifySnapshotId(contents.snapshotId);
      setSpotifyTracks(contents.tracks);

      const metadata = await lookupPlaylistMetadata(
        apiKey,
        contents.tracks.map((t) => ({ artist: t.artist, name: t.name })),
        setAnalysisProgress,
      );

      const tracks: Track[] = contents.tracks.map((t, i) => {
        const m = metadata[i];
        const hasBpm = m.bpm !== null;
        const hasKey = m.camelotKey !== null;
        return {
          id: t.id ?? t.uri,
          name: t.name,
          artist: t.artist,
          originalPosition: t.positionInPlaylist,
          bpm: m.bpm,
          camelotKey: m.camelotKey,
          metadataConfidence: hasBpm && hasKey ? 1 : hasBpm || hasKey ? 0.5 : 0,
        };
      });

      setEngineTracks(tracks);
      setAnalysisStatus('done');
    } catch (err) {
      setAnalysisStatus('error');
      setAnalysisError(errorMessage(err));
    }
  }

  function handleGenerate() {
    if (engineTracks.length === 0) return;
    setDjResult(optimizeOrder(engineTracks));
  }

  async function handleApplyConfirmed() {
    if (!selectedPlaylistId || !djResult || !spotifySnapshotId) return;
    setShowApplyDialog(false);
    setApplyStatus('loading');
    setApplyError(null);

    try {
      const byId = new Map(spotifyTracks.map((t) => [t.id ?? t.uri, t]));
      const targetOrder = djResult.order.map((track) => {
        const spotifyTrack = byId.get(track.id);
        if (!spotifyTrack) throw new Error(`Could not map track "${track.name}" back to a Spotify item.`);
        return spotifyTrack;
      });

      await applyPlaylistOrder(clientId, selectedPlaylistId, spotifySnapshotId, spotifyTracks, targetOrder);
      setApplyStatus('done');
    } catch (err) {
      setApplyStatus('error');
      setApplyError(err instanceof NotAuthenticatedError ? 'Session expired - please reconnect Spotify.' : errorMessage(err));
    }
  }

  function handleSaveSettings(newClientId: string, newApiKey: string) {
    setSpotifyClientId(newClientId);
    setGetSongBpmApiKey(newApiKey);
    setClientId(newClientId);
    setApiKey(newApiKey);
    setShowSettings(false);
  }

  const selectedPlaylist = playlists.find((p) => p.id === selectedPlaylistId) ?? null;
  const canApply = selectedPlaylist ? selectedPlaylist.isOwnedByCurrentUser || selectedPlaylist.collaborative : false;

  return (
    <main className="app">
      <header className="app-header">
        <h1>Spotify DJ Playlist Sorter</h1>
        <button className="settings-toggle" onClick={() => setShowSettings((s) => !s)}>
          Settings
        </button>
      </header>

      {showSettings && (
        <SettingsPanel clientId={clientId} apiKey={apiKey} onSave={handleSaveSettings} onClose={() => setShowSettings(false)} />
      )}

      <ConnectPanel
        user={user}
        status={authStatus}
        error={authError}
        canConnect={!!clientId}
        onConnect={handleConnect}
        onDisconnect={handleDisconnect}
      />

      {authStatus === 'connected' && (
        <PlaylistPicker playlists={playlists} loading={playlistsLoading} selectedId={selectedPlaylistId} onSelect={handleSelectPlaylist} />
      )}

      {selectedPlaylistId && (
        <div className="panel actions-panel">
          <button className="primary" disabled={analysisStatus === 'loading'} onClick={handleAnalyze}>
            {analysisStatus === 'loading' ? 'Analyzing...' : 'Analyze Playlist'}
          </button>
          {analysisStatus === 'done' && (
            <button className="primary" onClick={handleGenerate}>
              Generate DJ Order
            </button>
          )}
        </div>
      )}

      <AnalysisSummary status={analysisStatus} error={analysisError} progress={analysisProgress} tracks={engineTracks} />

      {djResult && (
        <>
          <OrderPreview originalOrder={engineTracks} djOrder={djResult.order} />

          <div className="panel actions-panel">
            {!canApply && <p className="hint">You can only apply changes to playlists you own or collaborate on.</p>}
            <button className="primary" disabled={!canApply || applyStatus === 'loading'} onClick={() => setShowApplyDialog(true)}>
              {applyStatus === 'loading' ? 'Applying...' : 'Apply Order to Spotify'}
            </button>
            {applyStatus === 'done' && <p className="success">Playlist updated on Spotify.</p>}
            {applyStatus === 'error' && applyError && <p className="error">{applyError}</p>}
          </div>
        </>
      )}

      {showApplyDialog && selectedPlaylist && djResult && (
        <ApplyDialog
          playlistName={selectedPlaylist.name}
          trackCount={djResult.order.length}
          onConfirm={handleApplyConfirmed}
          onCancel={() => setShowApplyDialog(false)}
        />
      )}
    </main>
  );
}

export default App;

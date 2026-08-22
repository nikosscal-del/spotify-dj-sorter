import type { SpotifyUser } from '../spotify/types';

interface ConnectPanelProps {
  user: SpotifyUser | null;
  status: 'idle' | 'connecting' | 'connected' | 'error';
  error: string | null;
  canConnect: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}

export function ConnectPanel({ user, status, error, canConnect, onConnect, onDisconnect }: ConnectPanelProps) {
  if (user && status === 'connected') {
    return (
      <div className="panel connect-panel connected">
        <div>
          Connected as <strong>{user.displayName ?? user.id}</strong>
        </div>
        <button onClick={onDisconnect}>Disconnect</button>
      </div>
    );
  }

  return (
    <div className="panel connect-panel">
      <button className="primary" disabled={!canConnect || status === 'connecting'} onClick={onConnect}>
        {status === 'connecting' ? 'Connecting...' : 'Connect Spotify'}
      </button>
      {!canConnect && <p className="hint">Add a Spotify Client ID in Settings first.</p>}
      {status === 'error' && error && <p className="error">{error}</p>}
    </div>
  );
}

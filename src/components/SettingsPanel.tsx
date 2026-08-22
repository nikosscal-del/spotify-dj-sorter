import { useState } from 'react';
import { SPOTIFY_REDIRECT_URI } from '../spotify/config';

interface SettingsPanelProps {
  clientId: string;
  apiKey: string;
  onSave: (clientId: string, apiKey: string) => void;
  onClose: () => void;
}

export function SettingsPanel({ clientId, apiKey, onSave, onClose }: SettingsPanelProps) {
  const [clientIdInput, setClientIdInput] = useState(clientId);
  const [apiKeyInput, setApiKeyInput] = useState(apiKey);

  return (
    <div className="panel settings-panel">
      <h2>Settings</h2>

      <label className="field">
        <span>Spotify Client ID</span>
        <input value={clientIdInput} onChange={(e) => setClientIdInput(e.target.value)} placeholder="from developer.spotify.com/dashboard" />
      </label>
      <p className="hint">
        Create a free app at{' '}
        <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">
          developer.spotify.com/dashboard
        </a>{' '}
        and add <code>{SPOTIFY_REDIRECT_URI}</code> as a Redirect URI.
      </p>

      <label className="field">
        <span>GetSongBPM API Key</span>
        <input value={apiKeyInput} onChange={(e) => setApiKeyInput(e.target.value)} placeholder="from getsongbpm.com/api" />
      </label>
      <p className="hint">
        Free key at{' '}
        <a href="https://getsongbpm.com/api" target="_blank" rel="noreferrer">
          getsongbpm.com/api
        </a>
        . Used to look up BPM and musical key for each track, since Spotify no longer provides this data through its
        public API.
      </p>

      <div className="actions">
        <button
          className="primary"
          disabled={!clientIdInput.trim() || !apiKeyInput.trim()}
          onClick={() => onSave(clientIdInput.trim(), apiKeyInput.trim())}
        >
          Save
        </button>
        <button onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

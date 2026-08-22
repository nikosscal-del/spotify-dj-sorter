import type { SpotifyPlaylistSummary } from '../spotify/types';

interface PlaylistPickerProps {
  playlists: SpotifyPlaylistSummary[];
  loading: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function PlaylistPicker({ playlists, loading, selectedId, onSelect }: PlaylistPickerProps) {
  if (loading) return <div className="panel">Loading playlists...</div>;
  if (playlists.length === 0) return <div className="panel">No playlists found.</div>;

  return (
    <div className="panel playlist-picker">
      <h2>Select a playlist</h2>
      <ul className="playlist-list">
        {playlists.map((p) => {
          const canReorder = p.isOwnedByCurrentUser || p.collaborative;
          return (
            <li key={p.id}>
              <button
                className={`playlist-item ${p.id === selectedId ? 'selected' : ''}`}
                onClick={() => onSelect(p.id)}
              >
                {p.imageUrl && <img src={p.imageUrl} alt="" />}
                <span className="playlist-name">{p.name}</span>
                <span className="playlist-meta">
                  {p.trackCount} tracks{!canReorder && ' - read-only'}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

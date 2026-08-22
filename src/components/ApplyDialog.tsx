interface ApplyDialogProps {
  playlistName: string;
  trackCount: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ApplyDialog({ playlistName, trackCount, onConfirm, onCancel }: ApplyDialogProps) {
  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h2>Apply new order to Spotify?</h2>
        <p>
          This will reorder all {trackCount} tracks in <strong>{playlistName}</strong> to match the DJ order shown in
          the preview. No tracks will be added, removed, or duplicated - only their order changes.
        </p>
        <div className="actions">
          <button className="primary" onClick={onConfirm}>
            Apply Order to Spotify
          </button>
          <button onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

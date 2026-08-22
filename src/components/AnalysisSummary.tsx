import type { Track } from '../dj-engine/types';
import type { AnalysisProgress } from '../metadata/getSongBpm';

interface AnalysisSummaryProps {
  status: 'idle' | 'loading' | 'done' | 'error';
  error: string | null;
  progress: AnalysisProgress | null;
  tracks: Track[];
}

export function AnalysisSummary({ status, error, progress, tracks }: AnalysisSummaryProps) {
  if (status === 'idle') return null;

  if (status === 'loading') {
    return (
      <div className="panel">
        <h2>Analyzing...</h2>
        {progress && (
          <p>
            Looking up BPM/key: {progress.completed} / {progress.total}
          </p>
        )}
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="panel">
        <h2>Analysis failed</h2>
        <p className="error">{error}</p>
      </div>
    );
  }

  const bpms = tracks.map((t) => t.bpm).filter((b): b is number => b !== null);
  const avgBpm = bpms.length > 0 ? bpms.reduce((a, b) => a + b, 0) / bpms.length : null;
  const minBpm = bpms.length > 0 ? Math.min(...bpms) : null;
  const maxBpm = bpms.length > 0 ? Math.max(...bpms) : null;
  const withKey = tracks.filter((t) => t.camelotKey !== null).length;
  const missing = tracks.filter((t) => t.bpm === null || t.camelotKey === null);

  return (
    <div className="panel">
      <h2>Analysis</h2>
      <div className="stat-grid">
        <div className="stat">
          <span className="stat-value">{tracks.length}</span>
          <span className="stat-label">tracks</span>
        </div>
        <div className="stat">
          <span className="stat-value">{avgBpm !== null ? avgBpm.toFixed(1) : '-'}</span>
          <span className="stat-label">avg BPM</span>
        </div>
        <div className="stat">
          <span className="stat-value">{minBpm !== null ? `${minBpm}-${maxBpm}` : '-'}</span>
          <span className="stat-label">BPM range</span>
        </div>
        <div className="stat">
          <span className="stat-value">
            {withKey} / {tracks.length}
          </span>
          <span className="stat-label">have key data</span>
        </div>
      </div>

      {missing.length > 0 && (
        <details className="missing-metadata">
          <summary>{missing.length} track(s) with incomplete metadata</summary>
          <ul>
            {missing.map((t) => (
              <li key={t.id}>
                {t.artist} - {t.name} ({t.bpm === null ? 'no BPM' : `${t.bpm} BPM`}, {t.camelotKey === null ? 'no key' : 'has key'})
              </li>
            ))}
          </ul>
        </details>
      )}

      <p className="hint">
        BPM/key data from{' '}
        <a href="https://getsongbpm.com" target="_blank" rel="noreferrer">
          GetSongBPM.com
        </a>
        .
      </p>
    </div>
  );
}

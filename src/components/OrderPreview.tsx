import { Fragment } from 'react';
import { camelotToString, transitionCost } from '../dj-engine';
import { DEFAULT_SCORING_CONFIG } from '../dj-engine/scoringConfig';
import type { Track } from '../dj-engine/types';

interface OrderPreviewProps {
  originalOrder: Track[];
  djOrder: Track[];
}

function costBucket(cost: number): 'good' | 'ok' | 'bad' {
  if (cost < 8) return 'good';
  if (cost < 25) return 'ok';
  return 'bad';
}

function TrackRow({ position, track }: { position: number; track: Track }) {
  return (
    <tr className={track.metadataConfidence < 1 ? 'low-confidence' : undefined}>
      <td>{position + 1}</td>
      <td>{track.name}</td>
      <td>{track.artist}</td>
      <td>{track.bpm ?? '-'}</td>
      <td>{track.camelotKey ? camelotToString(track.camelotKey) : '-'}</td>
    </tr>
  );
}

export function OrderPreview({ originalOrder, djOrder }: OrderPreviewProps) {
  return (
    <div className="panel order-preview">
      <h2>Preview</h2>
      <div className="order-columns">
        <div>
          <h3>Original Order</h3>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Track</th>
                <th>Artist</th>
                <th>BPM</th>
                <th>Key</th>
              </tr>
            </thead>
            <tbody>
              {originalOrder.map((t, i) => (
                <TrackRow key={t.id} position={i} track={t} />
              ))}
            </tbody>
          </table>
        </div>

        <div>
          <h3>DJ Order</h3>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Track</th>
                <th>Artist</th>
                <th>BPM</th>
                <th>Key</th>
              </tr>
            </thead>
            <tbody>
              {djOrder.map((t, i) => {
                const next = djOrder[i + 1];
                const cost = next ? transitionCost(t, next, DEFAULT_SCORING_CONFIG, djOrder.length) : null;
                return (
                  <Fragment key={t.id}>
                    <TrackRow position={i} track={t} />
                    {cost !== null && (
                      <tr className="transition-row">
                        <td colSpan={5}>
                          <span className={`transition-badge ${costBucket(cost)}`}>
                            {t.bpm ?? '?'} BPM / {t.camelotKey ? camelotToString(t.camelotKey) : '?'} {'→'}{' '}
                            {next.bpm ?? '?'} BPM / {next.camelotKey ? camelotToString(next.camelotKey) : '?'}
                          </span>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

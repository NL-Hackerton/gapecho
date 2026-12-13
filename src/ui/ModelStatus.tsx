import { useEffect, useState } from 'react';
import { embedder, type ModelStatus } from '../ai/embedder.ts';
import { MODELS, type ModelKey } from '../ai/models.ts';

export function useModelStatus(model: ModelKey): ModelStatus {
  const [status, setStatus] = useState<ModelStatus>(embedder.status[model]);
  useEffect(() => {
    setStatus(embedder.status[model]);
    return embedder.subscribe((m, s) => {
      if (m === model) setStatus(s);
    });
  }, [model]);
  return status;
}

/** Live region describing the on-device model download, so screen-reader users hear progress too. */
export function ModelProgress({ model }: { model: ModelKey }) {
  const status = useModelStatus(model);
  const info = MODELS[model];
  if (status.state === 'ready') {
    return (
      <p className="hint" role="status">
        On-device AI ready ({info.label.split(' (')[0]} model). Your notes stay in this browser.
      </p>
    );
  }
  if (status.state === 'error') {
    return (
      <p className="notice warn" role="status">
        The AI model could not load ({status.message.slice(0, 80)}). Gapecho will still check your explanation with key-word matching.
      </p>
    );
  }
  if (status.state === 'idle') return null;
  const pct = status.total ? Math.round((status.loaded / status.total) * 100) : 0;
  return (
    <div>
      <p className="hint">
        Downloading the on-device AI model once ({info.downloadMb} MB){pct ? `: ${pct}%.` : '…'} You can keep going meanwhile.
      </p>
      <div className="progress" role="progressbar" aria-label="AI model download" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div style={{ width: `${pct}%` }} />
      </div>
      {/* Announce only quarter milestones so screen readers are not flooded. */}
      <p className="sr-only" role="status">
        AI model download {Math.floor(pct / 25) * 25} percent
      </p>
    </div>
  );
}

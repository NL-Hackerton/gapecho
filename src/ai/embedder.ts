import type { ModelKey } from './models.ts';
import type { WorkerRequest, WorkerResponse } from './embed.worker.ts';

export type ModelStatus =
  | { state: 'idle' }
  | { state: 'loading'; loaded: number; total: number }
  | { state: 'ready' }
  | { state: 'error'; message: string };

type Listener = (model: ModelKey, status: ModelStatus) => void;

/** Promise API over the embedding worker, with per-model load status for the UI. */
class Embedder {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: number[][]) => void; reject: (e: Error) => void }>();
  private listeners = new Set<Listener>();
  readonly status: Record<ModelKey, ModelStatus> = { en: { state: 'idle' }, multi: { state: 'idle' } };

  private get w(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./embed.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => this.handle(e.data);
    }
    return this.worker;
  }

  private setStatus(model: ModelKey, status: ModelStatus) {
    this.status[model] = status;
    for (const l of this.listeners) l(model, status);
  }

  private handle(msg: WorkerResponse) {
    switch (msg.type) {
      case 'progress':
        this.setStatus(msg.model, { state: 'loading', loaded: msg.loaded, total: msg.total });
        break;
      case 'ready':
        this.setStatus(msg.model, { state: 'ready' });
        break;
      case 'vectors':
        this.pending.get(msg.id)?.resolve(msg.vectors);
        this.pending.delete(msg.id);
        break;
      case 'error':
        if (msg.model) this.setStatus(msg.model, { state: 'error', message: msg.message });
        if (msg.id !== undefined) {
          this.pending.get(msg.id)?.reject(new Error(msg.message));
          this.pending.delete(msg.id);
        }
        break;
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  load(model: ModelKey) {
    if (this.status[model].state === 'idle' || this.status[model].state === 'error') {
      this.setStatus(model, { state: 'loading', loaded: 0, total: 0 });
      this.w.postMessage({ type: 'load', model } satisfies WorkerRequest);
    }
  }

  embed(model: ModelKey, texts: string[]): Promise<number[][]> {
    if (!texts.length) return Promise.resolve([]);
    const id = this.nextId++;
    const { promise, resolve, reject } = Promise.withResolvers<number[][]>();
    this.pending.set(id, { resolve, reject });
    this.w.postMessage({ type: 'embed', id, model, texts } satisfies WorkerRequest);
    return promise;
  }
}

export const embedder = new Embedder();

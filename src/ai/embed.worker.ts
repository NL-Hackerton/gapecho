/// <reference lib="webworker" />
import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers';
import { MODELS, type ModelKey } from './models.ts';

/**
 * Runs sentence embeddings off the main thread. Everything happens in this
 * browser: the English model and the ONNX runtime are served by this site,
 * the optional multilingual model comes from the Hugging Face Hub once and is
 * cached by the browser afterwards.
 */

export type WorkerRequest =
  | { type: 'load'; model: ModelKey }
  | { type: 'embed'; id: number; model: ModelKey; texts: string[] };

export type WorkerResponse =
  | { type: 'progress'; model: ModelKey; loaded: number; total: number }
  | { type: 'ready'; model: ModelKey }
  | { type: 'vectors'; id: number; vectors: number[][] }
  | { type: 'error'; id?: number; model?: ModelKey; message: string };

const base = import.meta.env.BASE_URL;
env.localModelPath = `${base}models/`;
env.allowLocalModels = true;
env.allowRemoteModels = true;
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.wasmPaths = { mjs: `${base}ort/ort-wasm-simd-threaded.mjs`, wasm: `${base}ort/ort-wasm-simd-threaded.wasm` };
  env.backends.onnx.wasm.numThreads = 1;
}

const post = (msg: WorkerResponse) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg);
const pipelines = new Map<ModelKey, Promise<FeatureExtractionPipeline>>();

function load(model: ModelKey): Promise<FeatureExtractionPipeline> {
  let p = pipelines.get(model);
  if (!p) {
    const info = MODELS[model];
    // env is global to the worker, so it is not toggled per model: a Hub-only
    // model first gets a fast 404 from this site, then loads from the Hub.
    const files = new Map<string, { loaded: number; total: number }>();
    p = pipeline('feature-extraction', info.id, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (e: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (e.status === 'progress' && e.file) {
          files.set(e.file, { loaded: e.loaded ?? 0, total: e.total ?? 0 });
          let loaded = 0;
          let total = 0;
          for (const f of files.values()) {
            loaded += f.loaded;
            total += f.total;
          }
          post({ type: 'progress', model, loaded, total });
        }
      },
    }) as Promise<FeatureExtractionPipeline>;
    p.then(
      () => post({ type: 'ready', model }),
      (err: unknown) => {
        pipelines.delete(model);
        post({ type: 'error', model, message: String(err) });
      },
    );
    pipelines.set(model, p);
  }
  return p;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'load') {
    load(msg.model).catch(() => {});
    return;
  }
  try {
    const extractor = await load(msg.model);
    // Small batches keep memory flat for long notes (attention cost grows with batch x length).
    const vectors: number[][] = [];
    for (let i = 0; i < msg.texts.length; i += 32) {
      const output = await extractor(msg.texts.slice(i, i + 32), { pooling: 'mean', normalize: true });
      vectors.push(...(output.tolist() as number[][]));
    }
    post({ type: 'vectors', id: msg.id, vectors });
  } catch (err) {
    post({ type: 'error', id: msg.id, message: String(err) });
  }
};

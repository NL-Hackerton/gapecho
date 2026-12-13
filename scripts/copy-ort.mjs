// Copies the ONNX Runtime WebAssembly build (installed with @huggingface/transformers)
// into public/ort so the app serves it itself instead of depending on a CDN.
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'node_modules/onnxruntime-web/dist';
mkdirSync('public/ort', { recursive: true });
for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) copyFileSync(join(dist, f), join('public/ort', f));

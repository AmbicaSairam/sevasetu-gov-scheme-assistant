import { env, pipeline } from '@huggingface/transformers';

const model = process.env.LOCAL_ASR_MODEL || 'Xenova/whisper-tiny';

if (env.backends.onnx?.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
}

console.log(`[warmup-asr] Pre-caching ${model} (q8) for low-memory production runtime...`);
const t0 = Date.now();
await pipeline('automatic-speech-recognition', model, {
  dtype: 'q8',
  session_options: {
    intraOpNumThreads: 1,
    interOpNumThreads: 1,
    enableCpuMemArena: false,
    enableMemPattern: false,
  },
});
console.log(`[warmup-asr] Cached ${model} in ${Date.now() - t0}ms`);
process.exit(0);

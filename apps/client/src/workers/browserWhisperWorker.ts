import type { SupportedLanguage } from '@gsa/shared';

const WHISPER_LANG_MAP: Record<SupportedLanguage, string> = {
  en: 'english',
  te: 'telugu',
  hi: 'hindi',
};

interface WorkerRequest {
  id: string;
  samples: Float32Array;
  language: SupportedLanguage;
}

type TranscriberFn = (
  audio: Float32Array,
  options?: Record<string, unknown>
) => Promise<{ text: string }>;

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (msg: unknown) => void;
};

let pipelinePromise: Promise<TranscriberFn> | null = null;

async function getBrowserWhisper() {
  if (!pipelinePromise) {
    pipelinePromise = (async () => {
      const { pipeline, env } = await import('@huggingface/transformers');
      if (env.backends.onnx?.wasm) {
        env.backends.onnx.wasm.numThreads = 1;
      }
      workerScope.postMessage({ type: 'status', status: 'loading_model' });
      const pipe = await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', {
        dtype: 'q8',
        device: 'wasm',
      });
      return pipe as unknown as TranscriberFn;
    })();
  }
  return pipelinePromise;
}

workerScope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, samples, language } = event.data;
  try {
    const transcriber = await getBrowserWhisper();
    workerScope.postMessage({ type: 'status', status: 'transcribing' });
    const output = await transcriber(samples, {
      language: WHISPER_LANG_MAP[language] ?? 'english',
      task: 'transcribe',
    });
    workerScope.postMessage({
      type: 'result',
      id,
      text: (output.text ?? '').trim(),
    });
  } catch (err) {
    workerScope.postMessage({
      type: 'error',
      id,
      error: err instanceof Error ? err.message : 'Browser speech transcription failed',
    });
  }
};

import { env, pipeline } from '@huggingface/transformers';

interface WorkerInitConfig {
  model: string;
  dtype: 'q8';
}

interface TranscribeTaskMessage {
  type: 'transcribe';
  id: string;
  pcmBase64: string;
  language: string;
}

if (env.backends.onnx?.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
}

const SESSION_OPTIONS = {
  intraOpNumThreads: 1,
  interOpNumThreads: 1,
  enableCpuMemArena: false,
  enableMemPattern: false,
};

let transcriberPromise: Promise<
  (audio: Float32Array, options?: Record<string, unknown>) => Promise<{ text: string }>
> | null = null;

async function getTranscriber(model: string, dtype: 'q8') {
  if (!transcriberPromise) {
    transcriberPromise = pipeline('automatic-speech-recognition', model, {
      dtype,
      session_options: SESSION_OPTIONS,
    } as Record<string, unknown>) as unknown as Promise<
      (audio: Float32Array, options?: Record<string, unknown>) => Promise<{ text: string }>
    >;
  }
  return transcriberPromise;
}

const config: WorkerInitConfig = {
  model: process.argv[2] || 'Xenova/whisper-tiny',
  dtype: 'q8',
};

process.on('message', async (raw: unknown) => {
  const msg = raw as TranscribeTaskMessage | undefined;
  if (!msg || msg.type !== 'transcribe') return;

  try {
    const transcriber = await getTranscriber(config.model, config.dtype);
    const bytes = Buffer.from(msg.pcmBase64, 'base64');
    const float32Samples = new Float32Array(
      bytes.buffer,
      bytes.byteOffset,
      Math.floor(bytes.byteLength / 4)
    );
    const out = await transcriber(float32Samples, {
      language: msg.language,
      task: 'transcribe',
    });
    process.send?.({ type: 'result', id: msg.id, text: (out.text ?? '').trim() });
  } catch (err) {
    process.send?.({
      type: 'error',
      id: msg.id,
      error: err instanceof Error ? err.message : 'Whisper worker transcription failed',
    });
  }
});

// Signal parent ready cleanly so model loads lazily or eagerly without blocking IPC setup
process.send?.({ type: 'ready' });

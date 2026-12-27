import type { SupportedLanguage } from '@gsa/shared';

let sharedWorker: Worker | null = null;

function getWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(new URL('../workers/browserWhisperWorker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return sharedWorker;
}

export async function transcribeInBrowserWorker(
  pcm16k: Float32Array,
  language: SupportedLanguage,
  onStatus?: (status: 'loading_model' | 'transcribing') => void
): Promise<string> {
  if (typeof Worker === 'undefined') {
    throw new Error('Web Workers are unavailable in this browser.');
  }

  const worker = getWorker();
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const copy = new Float32Array(pcm16k);

  return await new Promise<string>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      sharedWorker?.terminate();
      sharedWorker = null;
      reject(new Error('Browser speech transcription timed out.'));
    }, 60_000);

    const onMessage = (event: MessageEvent<{ type: string; id?: string; text?: string; error?: string; status?: 'loading_model' | 'transcribing' }>) => {
      const data = event.data;
      if (data.type === 'status' && data.status) {
        onStatus?.(data.status);
        return;
      }
      if (data.id !== id) return;
      cleanup();
      if (data.type === 'error') {
        reject(new Error(data.error ?? 'Browser speech transcription failed.'));
      } else {
        resolve((data.text ?? '').trim());
      }
    };

    const onError = (err: ErrorEvent) => {
      cleanup();
      sharedWorker?.terminate();
      sharedWorker = null;
      reject(new Error(err.message || 'Browser speech worker failed to load.'));
    };

    const cleanup = () => {
      window.clearTimeout(timeout);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({ id, samples: copy, language }, [copy.buffer]);
  });
}

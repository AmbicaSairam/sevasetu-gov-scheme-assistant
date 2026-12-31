import {
  GetTranscriptionJobCommand,
  StartTranscriptionJobCommand,
} from '@aws-sdk/client-transcribe';
import {
  LanguageCode,
  MediaEncoding,
  StartStreamTranscriptionCommand,
} from '@aws-sdk/client-transcribe-streaming';
import type { SupportedLanguage } from '@gsa/shared';
import { fork, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AwsClientRegistry } from '../config/awsClients.js';
import type { AppConfig } from '../config/env.js';
import type { AwsRepository } from '../storage/awsRepository.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface TranscriptionResult {
  transcript: string;
  detectedLanguage: SupportedLanguage;
  provider: string;
}

const AWS_LANG_MAP: Record<SupportedLanguage, LanguageCode> = {
  en: LanguageCode.EN_IN,
  te: LanguageCode.TE_IN,
  hi: LanguageCode.HI_IN,
};

const WHISPER_LANG_MAP: Record<SupportedLanguage, string> = {
  en: 'english',
  te: 'telugu',
  hi: 'hindi',
};

/**
 * Parses a standard RIFF PCM WAV buffer into raw 16-bit PCM bytes + Float32Array samples.
 */
export function parseWavPcm(wavBuffer: Buffer): {
  sampleRate: number;
  channels: number;
  pcmBytes: Buffer;
  float32Samples: Float32Array;
} {
  if (wavBuffer.length < 44 || wavBuffer.toString('ascii', 0, 4) !== 'RIFF') {
    throw new Error('Expected 16-bit PCM WAV audio input.');
  }
  const channels = wavBuffer.readUInt16LE(22);
  const sampleRate = wavBuffer.readUInt32LE(24);
  const bitsPerSample = wavBuffer.readUInt16LE(34);
  if (bitsPerSample !== 16) {
    throw new Error(`Unsupported WAV bit depth: ${bitsPerSample}. Expected 16-bit PCM.`);
  }

  let offset = 12;
  let dataStart = 44;
  let dataLength = wavBuffer.length - 44;
  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    if (chunkId === 'data') {
      dataStart = offset + 8;
      dataLength = Math.min(chunkSize, wavBuffer.length - dataStart);
      break;
    }
    offset += 8 + chunkSize;
  }

  const pcmBytes = wavBuffer.subarray(dataStart, dataStart + dataLength);
  const sampleCount = Math.floor(pcmBytes.length / 2 / Math.max(1, channels));
  const float32Samples = new Float32Array(sampleCount);

  for (let i = 0; i < sampleCount; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) {
      const sample = pcmBytes.readInt16LE((i * channels + c) * 2);
      sum += sample / 32768.0;
    }
    float32Samples[i] = sum / channels;
  }

  return { sampleRate, channels, pcmBytes, float32Samples };
}

export function detectContainerMemoryLimitMb(): number | null {
  for (const cgroupPath of [
    '/sys/fs/cgroup/memory.max',
    '/sys/fs/cgroup/memory/memory.limit_in_bytes',
  ]) {
    try {
      const raw = fs.readFileSync(cgroupPath, 'utf8').trim();
      if (!raw || raw === 'max') continue;
      const bytes = Number(raw);
      if (Number.isFinite(bytes) && bytes > 64 * 1024 * 1024 && bytes < 32 * 1024 * 1024 * 1024) {
        return Math.round(bytes / (1024 * 1024));
      }
    } catch {
      // Host without Linux cgroup limits (macOS / Windows)
    }
  }
  return null;
}

export function resampleFloat32(
  samples: Float32Array,
  inputRate: number,
  targetRate = 16000
): Float32Array {
  if (inputRate === targetRate || samples.length === 0) return samples;
  const ratio = inputRate / targetRate;
  const outLen = Math.round(samples.length / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.round(i * ratio);
    const end = Math.min(samples.length, Math.round((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += samples[j];
      count++;
    }
    out[i] = count > 0 ? sum / count : 0;
  }
  return out;
}

export function computeAudioEnergy(samples: Float32Array): { rms: number; peak: number } {
  if (samples.length === 0) return { rms: 0, peak: 0 };
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) peak = abs;
    sumSq += samples[i] * samples[i];
  }
  return {
    rms: Math.sqrt(sumSq / samples.length),
    peak,
  };
}

export class AsrService {
  private worker: ChildProcess | null = null;
  private workerReadyPromise: Promise<ChildProcess> | null = null;
  private workerModel: string | null = null;
  private workerQueue: Promise<unknown> = Promise.resolve();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly config: AppConfig,
    private readonly clients: AwsClientRegistry,
    private readonly repo: AwsRepository
  ) {}

  async dispose(): Promise<void> {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.worker && !this.worker.killed) {
      this.worker.kill('SIGTERM');
    }
    this.worker = null;
    this.workerReadyPromise = null;
    this.workerModel = null;
  }

  isServerAsrSafe(): boolean {
    if (this.config.useTranscribe) return true;
    if (process.env.ALLOW_LOW_MEM_WHISPER === 'true') return true;
    const { isConstrainedHost } = this.resolveModelName();
    return !isConstrainedHost;
  }

  async transcribeAudio(params: {
    audioBuffer: Buffer;
    mimeType: string;
    languageHint?: SupportedLanguage;
  }): Promise<TranscriptionResult> {
    const langHint = params.languageHint ?? 'en';

    const looksLikeWav =
      params.mimeType.includes('wav') ||
      (params.audioBuffer.length >= 4 && params.audioBuffer.toString('ascii', 0, 4) === 'RIFF');

    if (looksLikeWav) {
      const { sampleRate, float32Samples } = parseWavPcm(params.audioBuffer);
      const durationSeconds = float32Samples.length / Math.max(1, sampleRate);
      const { rms, peak } = computeAudioEnergy(float32Samples);
      if (durationSeconds < 0.25 || (rms < 0.0018 && peak < 0.012)) {
        return {
          transcript: '',
          detectedLanguage: langHint,
          provider: 'silence-rejected',
        };
      }
    }

    if (this.config.useTranscribe) {
      try {
        if (looksLikeWav) {
          return await this.transcribeWithAwsStreaming(params.audioBuffer, langHint);
        }
        return await this.transcribeWithAwsBatch(params.audioBuffer, params.mimeType, langHint);
      } catch (err) {
        console.warn('[AsrService] AWS Transcribe failed; falling back to local Whisper ONNX:', err);
      }
    }

    if (!this.isServerAsrSafe()) {
      throw new Error(
        'Server local Whisper ASR is disabled in low-memory (512 MiB) mode when AWS Transcribe is off.'
      );
    }

    return await this.transcribeWithLocalWhisper(params.audioBuffer, langHint);
  }

  private async transcribeWithAwsStreaming(
    wavBuffer: Buffer,
    language: SupportedLanguage
  ): Promise<TranscriptionResult> {
    const { sampleRate, pcmBytes } = parseWavPcm(wavBuffer);
    const chunkSize = 8192;

    async function* audioStream() {
      for (let i = 0; i < pcmBytes.length; i += chunkSize) {
        yield {
          AudioEvent: {
            AudioChunk: pcmBytes.subarray(i, Math.min(i + chunkSize, pcmBytes.length)),
          },
        };
      }
    }

    const res = await this.clients.transcribeStreaming.send(
      new StartStreamTranscriptionCommand({
        LanguageCode: AWS_LANG_MAP[language],
        MediaEncoding: MediaEncoding.PCM,
        MediaSampleRateHertz: sampleRate,
        AudioStream: audioStream(),
      })
    );

    const parts: string[] = [];
    if (res.TranscriptResultStream) {
      for await (const event of res.TranscriptResultStream) {
        const results = event.TranscriptEvent?.Transcript?.Results ?? [];
        for (const r of results) {
          if (!r.IsPartial && r.Alternatives?.[0]?.Transcript) {
            parts.push(r.Alternatives[0].Transcript);
          }
        }
      }
    }

    return {
      transcript: parts.join(' ').trim(),
      detectedLanguage: language,
      provider: 'aws-transcribe-streaming',
    };
  }

  private async transcribeWithAwsBatch(
    audioBuffer: Buffer,
    mimeType: string,
    language: SupportedLanguage
  ): Promise<TranscriptionResult> {
    const mt = mimeType.toLowerCase();
    const ext = mt.includes('webm')
      ? 'webm'
      : mt.includes('ogg')
        ? 'ogg'
        : mt.includes('wav')
          ? 'wav'
          : mt.includes('flac')
            ? 'flac'
            : mt.includes('mp4') || mt.includes('m4a')
              ? 'mp4'
              : 'mp3';
    const key = `audio/uploads/asr-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    await this.repo.uploadAudioAsset(key, audioBuffer, mimeType, { includePresignedUrl: false });
    const jobName = `gsa-asr-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;

    try {
      await this.clients.transcribe.send(
        new StartTranscriptionJobCommand({
          TranscriptionJobName: jobName,
          LanguageCode: AWS_LANG_MAP[language],
          Media: { MediaFileUri: `s3://${this.config.s3Bucket}/${key}` },
        })
      );

      for (let attempt = 0; attempt < 25; attempt++) {
        await new Promise((r) => setTimeout(r, 1200));
        const status = await this.clients.transcribe.send(
          new GetTranscriptionJobCommand({ TranscriptionJobName: jobName })
        );
        const job = status.TranscriptionJob;
        if (job?.TranscriptionJobStatus === 'COMPLETED' && job.Transcript?.TranscriptFileUri) {
          const jsonResp = await fetch(job.Transcript.TranscriptFileUri);
          const jsonData = (await jsonResp.json()) as {
            results?: { transcripts?: Array<{ transcript?: string }> };
          };
          const transcript = jsonData.results?.transcripts?.[0]?.transcript ?? '';
          return {
            transcript: transcript.trim(),
            detectedLanguage: language,
            provider: 'aws-transcribe-batch',
          };
        }
        if (job?.TranscriptionJobStatus === 'FAILED') {
          throw new Error(job.FailureReason ?? 'AWS Transcribe job failed.');
        }
      }

      throw new Error('AWS Transcribe batch job timed out.');
    } finally {
      // Enforce privacy invariant: delete temporary citizen voice recording immediately after transcription
      await this.repo.deleteAudioAsset(key);
    }
  }

  private resolveModelName(): { model: string; isConstrainedHost: boolean } {
    const limitMb = detectContainerMemoryLimitMb();
    const isConstrainedHost =
      Boolean(process.env.RENDER) || (limitMb !== null && limitMb <= 768);
    const model =
      this.config.localAsrModel ||
      (isConstrainedHost ? 'Xenova/whisper-tiny' : 'Xenova/whisper-base');
    return { model, isConstrainedHost };
  }

  private resolveWorkerEntry(): { scriptPath: string; execArgv: string[] } {
    const sameDirJs = path.join(__dirname, 'asrWorker.js');
    if (fs.existsSync(sameDirJs)) {
      return { scriptPath: sameDirJs, execArgv: ['--max-old-space-size=256'] };
    }
    const distJs = path.resolve(__dirname, '../../dist/speech/asrWorker.js');
    if (fs.existsSync(distJs)) {
      return { scriptPath: distJs, execArgv: ['--max-old-space-size=256'] };
    }
    const devTs = path.join(__dirname, 'asrWorker.ts');
    return { scriptPath: devTs, execArgv: ['--max-old-space-size=256', '--import', 'tsx'] };
  }

  private scheduleWorkerIdleCleanup(isConstrainedHost: boolean): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
    }
    const idleMs = isConstrainedHost ? 12_000 : 90_000;
    this.idleTimer = setTimeout(() => {
      void this.dispose();
    }, idleMs);
    this.idleTimer.unref();
  }

  private async ensureWorker(model: string): Promise<ChildProcess> {
    if (this.worker && !this.worker.killed && this.workerModel === model) {
      return this.worker;
    }

    if (this.worker && this.workerModel !== model) {
      await this.dispose();
    }

    if (this.workerReadyPromise) {
      return this.workerReadyPromise;
    }

    const { scriptPath, execArgv } = this.resolveWorkerEntry();
    this.workerModel = model;

    this.workerReadyPromise = new Promise<ChildProcess>((resolve, reject) => {
      const child = fork(scriptPath, [model], {
        stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
        execArgv,
        env: {
          ...process.env,
          MALLOC_ARENA_MAX: '2',
          OMP_NUM_THREADS: '1',
          OPENBLAS_NUM_THREADS: '1',
          MKL_NUM_THREADS: '1',
          UV_THREADPOOL_SIZE: '1',
        },
      });

      let stderrTail = '';
      child.stderr?.on('data', (chunk: Buffer) => {
        stderrTail = `${stderrTail}${chunk.toString()}`.slice(-1000);
      });

      const startupTimer = setTimeout(() => {
        child.kill('SIGKILL');
        this.worker = null;
        this.workerReadyPromise = null;
        reject(new Error('ASR worker timed out starting up.'));
      }, 20_000);
      startupTimer.unref();

      const onMessage = (raw: unknown) => {
        const msg = raw as { type?: string } | undefined;
        if (msg?.type === 'ready') {
          clearTimeout(startupTimer);
          child.off('message', onMessage);
          this.worker = child;
          this.workerReadyPromise = null;
          resolve(child);
        }
      };

      child.on('message', onMessage);

      child.once('exit', (code, signal) => {
        clearTimeout(startupTimer);
        if (this.worker === child) {
          this.worker = null;
        }
        if (this.workerReadyPromise) {
          this.workerReadyPromise = null;
          reject(
            new Error(
              `ASR worker exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'none'}). ${stderrTail}`.trim()
            )
          );
        }
      });
    });

    return this.workerReadyPromise;
  }

  private async runInWorker(
    samples16k: Float32Array,
    language: SupportedLanguage
  ): Promise<{ text: string; model: string }> {
    const { model, isConstrainedHost } = this.resolveModelName();
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }

    const child = await this.ensureWorker(model);
    const id = crypto.randomUUID();
    const pcmBase64 = Buffer.from(
      samples16k.buffer,
      samples16k.byteOffset,
      samples16k.byteLength
    ).toString('base64');

    const text = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => {
        cleanupListeners();
        void this.dispose();
        reject(new Error('Voice transcription timed out. Please try a shorter sentence.'));
      }, 45_000);
      timeout.unref();

      const onMessage = (raw: unknown) => {
        const msg = raw as { type?: string; id?: string; text?: string; error?: string } | undefined;
        if (!msg || msg.id !== id) return;
        cleanupListeners();
        clearTimeout(timeout);
        if (msg.type === 'error') {
          reject(new Error(msg.error || 'Voice transcription failed.'));
        } else {
          resolve(msg.text ?? '');
        }
      };

      const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
        cleanupListeners();
        clearTimeout(timeout);
        if (this.worker === child) {
          this.worker = null;
        }
        reject(
          new Error(
            `Speech transcription worker interrupted (code=${code ?? 'null'}, signal=${signal ?? 'none'}). Please try again or type your message.`
          )
        );
      };

      const cleanupListeners = () => {
        child.off('message', onMessage);
        child.off('exit', onExit);
      };

      child.on('message', onMessage);
      child.once('exit', onExit);

      child.send({
        type: 'transcribe',
        id,
        pcmBase64,
        language: WHISPER_LANG_MAP[language],
      });
    });

    this.scheduleWorkerIdleCleanup(isConstrainedHost);
    return { text, model };
  }

  private async transcribeWithLocalWhisper(
    audioBuffer: Buffer,
    language: SupportedLanguage
  ): Promise<TranscriptionResult> {
    const { sampleRate, float32Samples } = parseWavPcm(audioBuffer);
    const samples16k = resampleFloat32(float32Samples, sampleRate, 16000);

    const run = this.workerQueue.then(() => this.runInWorker(samples16k, language));
    this.workerQueue = run.catch(() => undefined);

    const { text, model } = await run;

    return {
      transcript: text.trim(),
      detectedLanguage: language,
      provider: `local-whisper-onnx (${model})`,
    };
  }
}

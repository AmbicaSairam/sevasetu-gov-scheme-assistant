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
import type { AwsClientRegistry } from '../config/awsClients.js';
import type { AppConfig } from '../config/env.js';
import type { AwsRepository } from '../storage/awsRepository.js';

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

export class AsrService {
  private whisperPipelinePromise: Promise<unknown> | null = null;

  constructor(
    private readonly config: AppConfig,
    private readonly clients: AwsClientRegistry,
    private readonly repo: AwsRepository
  ) {}

  async transcribeAudio(params: {
    audioBuffer: Buffer;
    mimeType: string;
    languageHint?: SupportedLanguage;
  }): Promise<TranscriptionResult> {
    const langHint = params.languageHint ?? 'en';

    if (this.config.useTranscribe) {
      try {
        if (params.mimeType.includes('wav')) {
          return await this.transcribeWithAwsStreaming(params.audioBuffer, langHint);
        }
        return await this.transcribeWithAwsBatch(params.audioBuffer, params.mimeType, langHint);
      } catch {
        // Fallback to local Whisper ASR if live AWS credentials are unavailable
      }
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
    const ext = mimeType.includes('webm') ? 'webm' : mimeType.includes('ogg') ? 'ogg' : 'mp3';
    const key = `audio/uploads/asr-${Date.now()}.${ext}`;
    await this.repo.uploadAudioAsset(key, audioBuffer, mimeType);
    const jobName = `gsa-asr-${Date.now()}`;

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
  }

  private async getWhisperPipeline() {
    if (!this.whisperPipelinePromise) {
      this.whisperPipelinePromise = (async () => {
        const { pipeline } = await import('@huggingface/transformers');
        return await pipeline('automatic-speech-recognition', 'Xenova/whisper-small', {
          dtype: 'q8',
        });
      })();
    }
    return this.whisperPipelinePromise as Promise<
      (audio: Float32Array, options?: Record<string, unknown>) => Promise<{ text: string }>
    >;
  }

  private async transcribeWithLocalWhisper(
    audioBuffer: Buffer,
    language: SupportedLanguage
  ): Promise<TranscriptionResult> {
    const { float32Samples } = parseWavPcm(audioBuffer);
    const transcriber = await this.getWhisperPipeline();
    const output = await transcriber(float32Samples, {
      language: WHISPER_LANG_MAP[language],
      task: 'transcribe',
    });

    return {
      transcript: (output.text ?? '').trim(),
      detectedLanguage: language,
      provider: 'local-whisper-onnx',
    };
  }
}

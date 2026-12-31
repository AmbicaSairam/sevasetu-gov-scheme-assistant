import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { TranscribeClient, StartTranscriptionJobCommand, GetTranscriptionJobCommand } from '@aws-sdk/client-transcribe';
import { TranslateClient, TranslateTextCommand } from '@aws-sdk/client-translate';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { createAwsClients } from '../../src/config/awsClients.js';
import { loadConfig } from '../../src/config/env.js';
import { BedrockExtractor } from '../../src/nlu/bedrockExtractor.js';
import { AsrService, computeAudioEnergy, parseWavPcm, resampleFloat32 } from '../../src/speech/asrService.js';
import { TtsService } from '../../src/speech/ttsService.js';
import { AwsRepository } from '../../src/storage/awsRepository.js';
import { loadLocalDataFiles } from '../../src/storage/dynamoBootstrap.js';
import { TranslateService } from '../../src/translation/translateService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../../../data');

const bedrockMock = mockClient(BedrockRuntimeClient);
const pollyMock = mockClient(PollyClient);
const translateMock = mockClient(TranslateClient);
const s3Mock = mockClient(S3Client);
const transcribeMock = mockClient(TranscribeClient);

describe('AWS SDK Service Adapters (Bedrock, Polly, Translate, Transcribe PCM)', async () => {
  const { fields, schemes } = await loadLocalDataFiles(DATA_DIR);

  beforeEach(() => {
    bedrockMock.reset();
    pollyMock.reset();
    translateMock.reset();
    s3Mock.reset();
    transcribeMock.reset();
  });

  it('extracts structured attributes via Amazon Bedrock Converse tool calling', async () => {
    const config = loadConfig({ awsMode: 'aws', useBedrock: true });
    const clients = createAwsClients(config);

    bedrockMock.on(ConverseCommand).resolves({
      output: {
        message: {
          role: 'assistant',
          content: [
            {
              toolUse: {
                toolUseId: 'tool-1',
                name: 'extract_citizen_profile',
                input: {
                  detectedLanguage: 'te',
                  extractedFields: {
                    state: 'andhra_pradesh',
                    age: 65,
                    totalLandAcres: 2,
                    receivesOtherGovtPension: false,
                  },
                  focusedCategories: ['pension', 'farmer'],
                },
              },
            },
          ],
        },
      },
      stopReason: 'tool_use',
      usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
      metrics: { latencyMs: 50 },
    });

    const extractor = new BedrockExtractor(config, clients);
    const res = await extractor.extract({
      text: 'నా వయస్సు 65 ఏళ్ళు, ఆంధ్రప్రదేశ్, 2 ఎకరాల భూమి ఉంది',
      currentProfile: {},
      fieldDefinitions: fields,
      schemes,
    });

    expect(res.detectedLanguage).toBe('te');
    expect(res.updates.find((u) => u.field === 'age')?.value).toBe(65);
    expect(res.updates.find((u) => u.field === 'totalLandAcres')?.value).toBe(2);
    expect(res.focusedCategories).toEqual(['pension', 'farmer']);
  });

  it('synthesizes Hindi and English voice via Amazon Polly Neural and stores in S3', async () => {
    const config = loadConfig({ awsMode: 'aws', usePolly: true, localTtsEngine: 'none' });
    const clients = createAwsClients(config);
    const repo = new AwsRepository(config, clients);

    const fakeMp3 = Uint8Array.from([0x49, 0x44, 0x33, 0x01, 0x02]);
    pollyMock.on(SynthesizeSpeechCommand).resolves({
      AudioStream: {
        transformToByteArray: async () => fakeMp3,
      } as never,
    });
    s3Mock.on(PutObjectCommand).resolves({});

    const tts = new TtsService(config, clients, repo);
    const res = await tts.synthesize('आप इस योजना के पात्र हैं।', 'hi');

    expect(res.provider).toBe('aws-polly-neural');
    expect(res.audioBase64).toBe(Buffer.from(fakeMp3).toString('base64'));
    expect(res.fallbackToBrowserSpeech).toBe(false);
  });

  it('translates via Amazon Translate when enabled', async () => {
    const config = loadConfig({ awsMode: 'aws', useTranslate: true });
    const clients = createAwsClients(config);
    translateMock.on(TranslateTextCommand).resolves({
      TranslatedText: 'మీరు అర్హులు',
      SourceLanguageCode: 'en',
      TargetLanguageCode: 'te',
    });

    const service = new TranslateService(config, clients);
    const out = await service.translateText('You are eligible', 'en', 'te');
    expect(out.provider).toBe('aws-translate');
    expect(out.translatedText).toBe('మీరు అర్హులు');
  });

  it('parses 16kHz RIFF WAV PCM buffers cleanly for Amazon Transcribe Streaming & Whisper', () => {
    const samples = 1600; // 0.1s at 16kHz
    const buf = Buffer.alloc(44 + samples * 2);
    buf.write('RIFF', 0);
    buf.writeUInt32LE(36 + samples * 2, 4);
    buf.write('WAVE', 8);
    buf.write('fmt ', 12);
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20);
    buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(16000, 24);
    buf.writeUInt32LE(32000, 28);
    buf.writeUInt16LE(2, 32);
    buf.writeUInt16LE(16, 34);
    buf.write('data', 36);
    buf.writeUInt32LE(samples * 2, 40);
    buf.writeInt16LE(16384, 44);

    const parsed = parseWavPcm(buf);
    expect(parsed.sampleRate).toBe(16000);
    expect(parsed.channels).toBe(1);
    expect(parsed.float32Samples.length).toBe(samples);
    expect(parsed.float32Samples[0]).toBeCloseTo(0.5, 2);
  });

  it('rejects silent WAV audio safely before loading Whisper worker and resamples 48kHz audio', async () => {
    const config = loadConfig({ awsMode: 'local', useTranscribe: false });
    const clients = createAwsClients(config);
    const repo = new AwsRepository(config, clients);
    const asr = new AsrService(config, clients, repo);

    const samples = 16000; // 1s pure silence
    const buf = Buffer.alloc(44 + samples * 2);
    buf.write('RIFF', 0);
    buf.writeUInt32LE(36 + samples * 2, 4);
    buf.write('WAVE', 8);
    buf.write('fmt ', 12);
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20);
    buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(16000, 24);
    buf.writeUInt32LE(32000, 28);
    buf.writeUInt16LE(2, 32);
    buf.writeUInt16LE(16, 34);
    buf.write('data', 36);
    buf.writeUInt32LE(samples * 2, 40);

    const res = await asr.transcribeAudio({
      audioBuffer: buf,
      mimeType: 'audio/wav',
      languageHint: 'en',
    });
    expect(res.transcript).toBe('');
    expect(res.provider).toBe('silence-rejected');

    const hiRate = new Float32Array(4800).fill(0.25);
    const down = resampleFloat32(hiRate, 48000, 16000);
    expect(down.length).toBe(1600);
    expect(computeAudioEnergy(down).rms).toBeCloseTo(0.25, 2);

    const prevRender = process.env.RENDER;
    process.env.RENDER = 'true';
    expect(asr.isServerAsrSafe()).toBe(false);
    const awsAsr = new AsrService(
      loadConfig({ awsMode: 'aws', useTranscribe: true }),
      clients,
      repo
    );
    expect(awsAsr.isServerAsrSafe()).toBe(true);
    if (prevRender === undefined) delete process.env.RENDER;
    else process.env.RENDER = prevRender;

    await asr.dispose();
    await awsAsr.dispose();
  });

  it('filters hallucinated Bedrock fields and populates focusedSchemeIds deterministically', async () => {
    const config = loadConfig({ awsMode: 'aws', useBedrock: true });
    const clients = createAwsClients(config);

    bedrockMock.on(ConverseCommand).resolves({
      output: {
        message: {
          role: 'assistant',
          content: [
            {
              toolUse: {
                toolUseId: 'tool-2',
                name: 'extract_citizen_profile',
                input: {
                  detectedLanguage: 'en',
                  extractedFields: {
                    age: 65,
                    hallucinatedField: 'should-be-dropped',
                    totalLandAcres: -5,
                  },
                  focusedCategories: ['farmer'],
                },
              },
            },
          ],
        },
      },
      stopReason: 'tool_use',
      usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
      metrics: { latencyMs: 50 },
    });

    const extractor = new BedrockExtractor(config, clients);
    const res = await extractor.extract({
      text: 'Am I eligible for PM-KISAN? I am 65.',
      currentProfile: {},
      fieldDefinitions: fields,
      schemes,
    });

    expect(res.updates.map((u) => u.field)).toEqual(['age']);
    expect(res.focusedSchemeIds).toContain('pm-kisan');
  });

  it('deletes temporary uploaded audio from S3 after AWS Transcribe batch completes or fails', async () => {
    const config = loadConfig({ awsMode: 'aws', useTranscribe: true });
    const clients = createAwsClients(config);
    const repo = new AwsRepository(config, clients);
    repo.setMemoryFallbackMode(false);
    const asr = new AsrService(config, clients, repo);

    s3Mock.on(PutObjectCommand).resolves({});
    s3Mock.on(DeleteObjectCommand).resolves({});
    transcribeMock.on(StartTranscriptionJobCommand).resolves({});
    transcribeMock.on(GetTranscriptionJobCommand).resolves({
      TranscriptionJob: {
        TranscriptionJobStatus: 'FAILED',
        FailureReason: 'Simulated failure',
      },
    });

    // Even when AWS Transcribe fails, it must attempt S3 DeleteObject before falling back
    await asr
      .transcribeAudio({
        audioBuffer: Buffer.from('fake-webm-bytes'),
        mimeType: 'audio/webm',
        languageHint: 'en',
      })
      .catch(() => undefined);

    const deleteCalls = s3Mock.commandCalls(DeleteObjectCommand);
    expect(deleteCalls.length).toBe(1);
    expect(deleteCalls[0].args[0].input.Key).toMatch(/^audio\/uploads\/asr-.*\.webm$/);
    await asr.dispose();
  });
});

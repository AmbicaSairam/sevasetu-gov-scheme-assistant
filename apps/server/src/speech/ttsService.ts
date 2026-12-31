import { Engine, LanguageCode, OutputFormat, SynthesizeSpeechCommand, VoiceId } from '@aws-sdk/client-polly';
import type { SupportedLanguage } from '@gsa/shared';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import type { AwsClientRegistry } from '../config/awsClients.js';
import type { AppConfig } from '../config/env.js';
import type { AwsRepository } from '../storage/awsRepository.js';

export interface TtsResult {
  audioBase64?: string;
  audioUrl?: string;
  mimeType: string;
  provider: string;
  fallbackToBrowserSpeech: boolean;
}

const EDGE_VOICE_MAP: Record<SupportedLanguage, string> = {
  en: 'en-IN-NeerjaNeural',
  te: 'te-IN-ShrutiNeural',
  hi: 'hi-IN-SwaraNeural',
};

export class TtsService {
  constructor(
    private readonly config: AppConfig,
    private readonly clients: AwsClientRegistry,
    private readonly repo: AwsRepository
  ) {}

  async synthesize(text: string, language: SupportedLanguage): Promise<TtsResult> {
    const cleanText = text.trim().slice(0, 2800);
    if (!cleanText) {
      return {
        mimeType: 'audio/mpeg',
        provider: 'empty',
        fallbackToBrowserSpeech: true,
      };
    }

    // Amazon Polly supports en-IN & hi-IN natively (Kajal neural voice); Telugu uses Neural TTS
    if (this.config.usePolly && (language === 'en' || language === 'hi')) {
      try {
        const res = await this.clients.polly.send(
          new SynthesizeSpeechCommand({
            Text: cleanText,
            OutputFormat: OutputFormat.MP3,
            Engine: Engine.NEURAL,
            LanguageCode: language === 'hi' ? LanguageCode.hi_IN : LanguageCode.en_IN,
            VoiceId: (language === 'hi' ? this.config.pollyVoiceHi : this.config.pollyVoiceEn) as VoiceId,
          })
        );

        if (res.AudioStream) {
          const bytes = await res.AudioStream.transformToByteArray();
          const buffer = Buffer.from(bytes);
          return await this.persistAndReturn(buffer, 'audio/mpeg', 'aws-polly-neural');
        }
      } catch (err) {
        console.warn(
          '[TtsService] Amazon Polly synthesis failed; falling back:',
          err instanceof Error ? err.message : err
        );
      }
    }

    if (this.config.localTtsEngine === 'neural-edge') {
      try {
        const buffer = await this.synthesizeWithEdgeNeural(cleanText, language);
        return await this.persistAndReturn(
          buffer,
          'audio/mpeg',
          language === 'te' ? 'neural-edge-telugu' : 'neural-edge'
        );
      } catch (err) {
        console.warn(
          '[TtsService] Edge neural TTS failed; falling back to browser speechSynthesis:',
          err instanceof Error ? err.message : err
        );
      }
    }

    return {
      mimeType: 'audio/mpeg',
      provider: 'browser-speech-synthesis',
      fallbackToBrowserSpeech: true,
    };
  }

  private async persistAndReturn(
    buffer: Buffer,
    mimeType: string,
    provider: string
  ): Promise<TtsResult> {
    let audioUrl: string | undefined;
    try {
      const key = `audio/tts/tts-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp3`;
      const uploaded = await this.repo.uploadAudioAsset(key, buffer, mimeType);
      audioUrl = uploaded.presignedUrl;
    } catch {
      // Base64 still allows playback even if S3 local isn't running
    }

    return {
      audioBase64: buffer.toString('base64'),
      audioUrl,
      mimeType,
      provider,
      fallbackToBrowserSpeech: false,
    };
  }

  private async synthesizeWithEdgeNeural(
    text: string,
    language: SupportedLanguage
  ): Promise<Buffer> {
    const tts = new MsEdgeTTS();
    await tts.setMetadata(
      EDGE_VOICE_MAP[language],
      OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
    );

    const { audioStream } = tts.toStream(text);
    const chunks: Buffer[] = [];

    return await new Promise<Buffer>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Edge TTS timed out')), 4500);
      audioStream.on('data', (chunk: Buffer) => chunks.push(chunk));
      audioStream.on('end', () => {
        clearTimeout(timeout);
        const out = Buffer.concat(chunks);
        if (out.length === 0) {
          reject(new Error('Edge TTS produced empty audio'));
        } else {
          resolve(out);
        }
      });
      audioStream.on('error', (err: Error) => {
        clearTimeout(timeout);
        reject(err);
      });
    });
  }
}

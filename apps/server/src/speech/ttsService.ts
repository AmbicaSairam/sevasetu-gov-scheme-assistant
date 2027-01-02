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
  resolvedLanguage: SupportedLanguage;
  voiceName?: string;
  fallbackToBrowserSpeech: boolean;
}

const EDGE_VOICE_MAP: Record<SupportedLanguage, string> = {
  en: 'en-IN-NeerjaNeural',
  te: 'te-IN-ShrutiNeural',
  hi: 'hi-IN-SwaraNeural',
};

const CONJUNCTION_MAP: Record<SupportedLanguage, string> = {
  en: 'and',
  te: 'మరియు',
  hi: 'और',
};

const RUPEES_MAP: Record<SupportedLanguage, string> = {
  en: 'rupees',
  te: 'రూపాయలు',
  hi: 'रुपये',
};

/**
 * Determines the true speech language from the Unicode script of the text so Telugu or Hindi
 * replies are NEVER accidentally routed to an English voice.
 */
export function resolveSpeechLanguage(
  text: string,
  requestedLanguage: SupportedLanguage
): SupportedLanguage {
  const teluguChars = (text.match(/[\u0C00-\u0C7F]/g) ?? []).length;
  const devanagariChars = (text.match(/[\u0900-\u097F]/g) ?? []).length;
  const latinChars = (text.match(/[a-zA-Z]/g) ?? []).length;

  // Prefer Indic script whenever present meaningfully, so mixed scheme acronyms like "PM-KISAN" or "AP"
  // inside a Telugu/Hindi answer still speak with the Telugu/Hindi neural voice.
  if (teluguChars >= 4 && teluguChars >= devanagariChars) return 'te';
  if (devanagariChars >= 4 && devanagariChars > teluguChars) return 'hi';
  if (teluguChars > 0 && latinChars <= 20) return 'te';
  if (devanagariChars > 0 && latinChars <= 20) return 'hi';

  return requestedLanguage;
}

export function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Cleans abbreviations, symbols, URLs, and XML-unsafe characters so neural TTS reads naturally
 * and never aborts on unescaped `&` / `<` / `>` inside SSML.
 */
export function prepareSpeechText(rawText: string, language: SupportedLanguage): string {
  const rupees = RUPEES_MAP[language];
  const conj = CONJUNCTION_MAP[language];

  return rawText
    // Remove invisible control chars except newline/tab
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    // Strip full URLs that sound noisy when read aloud
    .replace(/https?:\/\/\S+/gi, '')
    // Expand currency notations into natural spoken words
    .replace(/రూ\.\s*/g, `${rupees} `)
    .replace(/रु\.\s*/g, `${rupees} `)
    .replace(/₹\s*/g, `${rupees} `)
    .replace(/\bRs\.?\s*/gi, `${rupees} `)
    // Replace ampersands with spoken conjunction BEFORE XML escaping
    .replace(/\s*&\s*/g, ` ${conj} `)
    // Soften slashes between words so "గ్రామ/వార్డు" reads fluidly
    .replace(/\s*\/\s*/g, language === 'te' ? ' లేదా ' : language === 'hi' ? ' या ' : ' or ')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitSpeechChunks(text: string, maxChars = 650): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const sentences = cleaned.split(/(?<=[.!?।])\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      // Split overly long sentence on commas/spaces
      const words = sentence.split(/\s+/);
      let sub = '';
      for (const word of words) {
        if (sub.length + word.length + 1 > maxChars && sub) {
          chunks.push(sub.trim());
          sub = word;
        } else {
          sub = sub ? `${sub} ${word}` : word;
        }
      }
      if (sub.trim()) chunks.push(sub.trim());
      continue;
    }

    if (current.length + sentence.length + 1 > maxChars && current) {
      chunks.push(current.trim());
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

export class TtsService {
  constructor(
    private readonly config: AppConfig,
    private readonly clients: AwsClientRegistry,
    private readonly repo: AwsRepository
  ) {}

  async synthesize(text: string, language: SupportedLanguage): Promise<TtsResult> {
    const trimmed = text.trim().slice(0, 3000);
    const resolvedLanguage = resolveSpeechLanguage(trimmed, language);
    const speechText = prepareSpeechText(trimmed, resolvedLanguage);

    if (!speechText) {
      return {
        mimeType: 'audio/mpeg',
        provider: 'empty',
        resolvedLanguage,
        fallbackToBrowserSpeech: true,
      };
    }

    // Amazon Polly supports en-IN & hi-IN natively (Kajal neural voice); Telugu uses Edge Neural TTS
    if (this.config.usePolly && (resolvedLanguage === 'en' || resolvedLanguage === 'hi')) {
      try {
        const voiceId = (
          resolvedLanguage === 'hi' ? this.config.pollyVoiceHi : this.config.pollyVoiceEn
        ) as VoiceId;
        const res = await this.clients.polly.send(
          new SynthesizeSpeechCommand({
            Text: speechText,
            OutputFormat: OutputFormat.MP3,
            Engine: Engine.NEURAL,
            LanguageCode: resolvedLanguage === 'hi' ? LanguageCode.hi_IN : LanguageCode.en_IN,
            VoiceId: voiceId,
          })
        );

        if (res.AudioStream) {
          const bytes = await res.AudioStream.transformToByteArray();
          const buffer = Buffer.from(bytes);
          return await this.persistAndReturn(
            buffer,
            'audio/mpeg',
            'aws-polly-neural',
            resolvedLanguage,
            voiceId
          );
        }
      } catch (err) {
        console.warn(
          '[TtsService] Amazon Polly synthesis failed; falling back:',
          err instanceof Error ? err.message : err
        );
      }
    }

    if (this.config.localTtsEngine === 'neural-edge') {
      const voiceName = EDGE_VOICE_MAP[resolvedLanguage];
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const buffer = await this.synthesizeWithEdgeNeural(speechText, resolvedLanguage);
          return await this.persistAndReturn(
            buffer,
            'audio/mpeg',
            resolvedLanguage === 'te'
              ? 'neural-edge-telugu'
              : resolvedLanguage === 'hi'
                ? 'neural-edge-hindi'
                : 'neural-edge-english',
            resolvedLanguage,
            voiceName
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          // Don't retry if DNS/network is obviously unreachable
          if (attempt === 2 || /ENOTFOUND|ECONNREFUSED|EAI_AGAIN/i.test(msg)) {
            console.warn(
              `[TtsService] Edge neural TTS failed (${voiceName}); falling back to browser speechSynthesis:`,
              msg
            );
            break;
          }
        }
      }
    }

    return {
      mimeType: 'audio/mpeg',
      provider: 'browser-speech-synthesis',
      resolvedLanguage,
      fallbackToBrowserSpeech: true,
    };
  }

  private async persistAndReturn(
    buffer: Buffer,
    mimeType: string,
    provider: string,
    resolvedLanguage: SupportedLanguage,
    voiceName?: string
  ): Promise<TtsResult> {
    let audioUrl: string | undefined;
    try {
      const key = `audio/tts/tts-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp3`;
      const uploaded = await this.repo.uploadAudioAsset(key, buffer, mimeType);
      audioUrl = uploaded.presignedUrl;
    } catch {
      // Base64 still allows instant playback even when S3 local is inactive
    }

    return {
      audioBase64: buffer.toString('base64'),
      audioUrl,
      mimeType,
      provider,
      resolvedLanguage,
      voiceName,
      fallbackToBrowserSpeech: false,
    };
  }

  private async synthesizeChunkWithTimeout(
    tts: MsEdgeTTS,
    chunk: string,
    timeoutMs: number
  ): Promise<Buffer> {
    // MsEdgeTTS interpolates directly into SSML <prosody>${input}</prosody>; always XML-escape!
    const safeSsmlText = escapeXml(chunk);
    const { audioStream } = tts.toStream(safeSsmlText);
    const chunks: Buffer[] = [];

    return await new Promise<Buffer>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        audioStream.destroy();
        reject(new Error(`Edge TTS timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      audioStream.on('data', (d: Buffer) => chunks.push(d));
      audioStream.on('end', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const out = Buffer.concat(chunks);
        if (out.length === 0) {
          reject(new Error('Edge TTS produced empty audio'));
        } else {
          resolve(out);
        }
      });
      audioStream.on('error', (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  private async synthesizeWithEdgeNeural(
    speechText: string,
    language: SupportedLanguage
  ): Promise<Buffer> {
    const voiceName = EDGE_VOICE_MAP[language];
    const tts = new MsEdgeTTS({ connectionTimeoutMs: 10000, synthesisTimeoutMs: 18000 });
    const textChunks = splitSpeechChunks(speechText, 650);
    const audioBuffers: Buffer[] = [];

    try {
      await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, {
        voiceLocale: language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN',
      });

      for (const chunk of textChunks) {
        const part = await this.synthesizeChunkWithTimeout(tts, chunk, 15000);
        audioBuffers.push(part);
      }

      if (audioBuffers.length === 0) {
        throw new Error('Edge TTS produced no audio chunks');
      }
      return Buffer.concat(audioBuffers);
    } finally {
      try {
        tts.close();
      } catch {
        // Ignore socket teardown errors
      }
    }
  }
}

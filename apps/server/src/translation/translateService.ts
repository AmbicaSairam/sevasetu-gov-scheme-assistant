import { TranslateTextCommand } from '@aws-sdk/client-translate';
import type { SupportedLanguage } from '@gsa/shared';
import type { AwsClientRegistry } from '../config/awsClients.js';
import type { AppConfig } from '../config/env.js';

export class TranslateService {
  constructor(
    private readonly config: AppConfig,
    private readonly clients: AwsClientRegistry
  ) {}

  async translateText(
    text: string,
    sourceLang: SupportedLanguage,
    targetLang: SupportedLanguage
  ): Promise<{ translatedText: string; provider: string }> {
    if (sourceLang === targetLang || !text.trim()) {
      return { translatedText: text, provider: 'passthrough' };
    }

    if (this.config.useTranslate) {
      try {
        const res = await this.clients.translate.send(
          new TranslateTextCommand({
            Text: text,
            SourceLanguageCode: sourceLang,
            TargetLanguageCode: targetLang,
          })
        );
        if (res.TranslatedText) {
          return { translatedText: res.TranslatedText, provider: 'aws-translate' };
        }
      } catch (err) {
        console.warn('[TranslateService] AWS Translate failed; using local templates:', err);
      }
    }

    return { translatedText: text, provider: 'local-multilingual-templates' };
  }
}

import type {
  CitizenProfile,
  FieldDefinition,
  PendingConfirmation,
  SchemeDefinition,
  SupportedLanguage,
} from '@gsa/shared';
import type { AwsClientRegistry } from '../config/awsClients.js';
import type { AppConfig } from '../config/env.js';
import { BedrockExtractor } from './bedrockExtractor.js';
import { parseUtteranceLocally, type ParsedUtteranceResult } from './multilingualParser.js';

export interface NluResult extends ParsedUtteranceResult {
  provider: string;
}

export class NluService {
  private readonly bedrockExtractor: BedrockExtractor;

  constructor(
    private readonly config: AppConfig,
    clients: AwsClientRegistry
  ) {
    this.bedrockExtractor = new BedrockExtractor(config, clients);
  }

  async parseUserTurn(params: {
    text: string;
    preferredLanguage?: SupportedLanguage;
    currentProfile: CitizenProfile;
    fieldDefinitions: FieldDefinition[];
    schemes: SchemeDefinition[];
    pendingConfirmations?: PendingConfirmation[];
    lastFollowUpField?: string | null;
  }): Promise<NluResult> {
    if (this.config.useBedrock) {
      try {
        const bedrockParsed = await this.bedrockExtractor.extract(params);
        return {
          ...bedrockParsed,
          provider: `aws-bedrock:${this.config.bedrockModelId}`,
        };
      } catch (err) {
        console.warn('[NluService] AWS Bedrock extraction failed; falling back to local schema NLU:', err);
      }
    }

    const localParsed = parseUtteranceLocally(params);
    return {
      ...localParsed,
      provider: 'local-multilingual-schema-nlu',
    };
  }
}

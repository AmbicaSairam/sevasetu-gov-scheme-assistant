import { ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import type { DocumentType } from '@smithy/types';
import type {
  CitizenProfile,
  ExtractedFieldDelta,
  FieldDefinition,
  PendingConfirmation,
  PrimitiveFieldValue,
  SchemeDefinition,
  SupportedLanguage,
} from '@gsa/shared';
import type { AwsClientRegistry } from '../config/awsClients.js';
import type { AppConfig } from '../config/env.js';
import type { ParsedUtteranceResult } from './multilingualParser.js';

export class BedrockExtractor {
  constructor(
    private readonly config: AppConfig,
    private readonly clients: AwsClientRegistry
  ) {}

  async extract(params: {
    text: string;
    preferredLanguage?: SupportedLanguage;
    currentProfile: CitizenProfile;
    fieldDefinitions: FieldDefinition[];
    schemes: SchemeDefinition[];
    pendingConfirmations?: PendingConfirmation[];
    lastFollowUpField?: string | null;
  }): Promise<ParsedUtteranceResult> {
    // Build dynamic JSON schema properties from field-schema.json so no scheme fields are hardcoded
    const profileProperties: Record<string, DocumentType> = {};
    for (const def of params.fieldDefinitions) {
      if (def.type === 'number') {
        profileProperties[def.key] = { type: 'number', description: def.label.en };
      } else if (def.type === 'boolean') {
        profileProperties[def.key] = { type: 'boolean', description: def.label.en };
      } else if (def.type === 'enum' && def.options) {
        profileProperties[def.key] = {
          type: 'string',
          enum: def.options.map((o) => o.value),
          description: def.label.en,
        };
      } else {
        profileProperties[def.key] = { type: 'string', description: def.label.en };
      }
    }

    const categories = Array.from(new Set(params.schemes.map((s) => s.category)));
    const fieldMap = new Map(params.fieldDefinitions.map((f) => [f.key, f]));

    const systemPrompt = [
      'You are a strict NLU attribute extractor for an Indian Government Scheme Eligibility Assistant supporting English (en), Telugu (te), and Hindi (hi).',
      'CRITICAL RULE: You MUST NEVER decide or speculate about scheme eligibility. Only extract structured citizen profile values explicitly stated or unmistakably implied by the user utterance.',
      'Convert regional units: convert lakhs (100000), thousands (1000), cents (1/100 acre), hectares (2.471 acres) into standard numbers.',
      'If there is an active confirmation question and the user confirms or corrects it, populate confirmationAction.',
      params.lastFollowUpField
        ? `The assistant just asked about the field "${params.lastFollowUpField}". Interpret concise replies like yes/no/numbers in that context.`
        : '',
      params.pendingConfirmations?.[0]
        ? `Pending confirmation field: "${params.pendingConfirmations[0].field}" (proposed value: ${String(params.pendingConfirmations[0].proposedValue)}).`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const command = new ConverseCommand({
      modelId: this.config.bedrockModelId,
      system: [{ text: systemPrompt }],
      messages: [
        {
          role: 'user',
          content: [
            {
              text: `Current known profile: ${JSON.stringify(params.currentProfile)}\nUser utterance: "${params.text}"`,
            },
          ],
        },
      ],
      toolConfig: {
        tools: [
          {
            toolSpec: {
              name: 'extract_citizen_profile',
              description: 'Extract detected language, profile field updates, focused categories, and confirmation response.',
              inputSchema: {
                json: {
                  type: 'object',
                  properties: {
                    detectedLanguage: { type: 'string', enum: ['en', 'te', 'hi'] },
                    extractedFields: { type: 'object', properties: profileProperties },
                    focusedCategories: {
                      type: 'array',
                      items: { type: 'string', enum: categories },
                    },
                    confirmationAction: {
                      type: 'object',
                      properties: {
                        field: { type: 'string' },
                        accepted: { type: 'boolean' },
                        correctedValue: { type: ['string', 'number', 'boolean'] },
                      },
                      required: ['field', 'accepted'],
                    },
                  },
                  required: ['detectedLanguage', 'extractedFields'],
                } as DocumentType,
              },
            },
          },
        ],
        toolChoice: { tool: { name: 'extract_citizen_profile' } },
      },
      inferenceConfig: { temperature: 0, maxTokens: 700 },
    });

    const response = await this.clients.bedrock.send(command);
    const contentBlocks = response.output?.message?.content ?? [];
    const toolBlock = contentBlocks.find((b) => 'toolUse' in b && b.toolUse?.name === 'extract_citizen_profile');
    const toolInput = (toolBlock as { toolUse?: { input?: Record<string, unknown> } } | undefined)?.toolUse?.input;

    if (!toolInput) {
      throw new Error('Bedrock did not return structured extract_citizen_profile tool output.');
    }

    const detectedLanguage = (['en', 'te', 'hi'].includes(String(toolInput.detectedLanguage))
      ? toolInput.detectedLanguage
      : params.preferredLanguage ?? 'en') as SupportedLanguage;

    const rawFields = (toolInput.extractedFields ?? {}) as Record<string, PrimitiveFieldValue>;
    const updates: ExtractedFieldDelta[] = Object.entries(rawFields)
      .filter(([field, val]) => {
        if (val === undefined || val === null || val === '') return false;
        const def = fieldMap.get(field);
        if (!def) return false;
        if (def.type === 'number') {
          if (typeof val !== 'number' || !Number.isFinite(val)) return false;
          if (def.min !== undefined && val < def.min) return false;
          if (def.max !== undefined && val > def.max) return false;
        }
        if (def.type === 'boolean' && typeof val !== 'boolean') return false;
        if (def.type === 'enum' && def.options) {
          return def.options.some((o) => o.value === String(val));
        }
        return true;
      })
      .map(([field, value]) => ({
        field,
        value,
        confidence: 0.95,
        needsConfirmation: Boolean(fieldMap.get(field)?.requiresConfirmation),
      }));

    // Match focused schemes deterministically from scheme titles/IDs
    const lowerText = params.text.toLowerCase();
    const focusedSchemeIds: string[] = [];
    const focusedCategories = new Set<string>(
      Array.isArray(toolInput.focusedCategories)
        ? (toolInput.focusedCategories as string[])
        : []
    );
    for (const scheme of params.schemes) {
      const tokens = [
        scheme.id.toLowerCase(),
        scheme.name.en.toLowerCase(),
        scheme.name.te.toLowerCase(),
        scheme.name.hi.toLowerCase(),
        scheme.id.replace(/-/g, ' '),
      ];
      if (tokens.some((tok) => lowerText.includes(tok))) {
        focusedSchemeIds.push(scheme.id);
        focusedCategories.add(scheme.category);
      }
    }

    const confAction = toolInput.confirmationAction as ParsedUtteranceResult['confirmationResponse'] | undefined;

    return {
      detectedLanguage,
      updates,
      focusedCategories: Array.from(focusedCategories),
      focusedSchemeIds,
      confirmationResponse: confAction,
    };
  }
}

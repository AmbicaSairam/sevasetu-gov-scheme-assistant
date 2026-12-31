import crypto from 'node:crypto';
import type {
  ChatTurnRequest,
  ChatTurnResponse,
  CitizenProfile,
  ConversationMessage,
  FieldDefinition,
  PendingConfirmation,
  PrimitiveFieldValue,
  SessionRecord,
  SupportedLanguage,
} from '@gsa/shared';
import { formatDisplayValue, normalizeProfile } from '../engine/profileNormalizer.js';
import { selectNextFollowUpQuestion } from '../engine/questionSelector.js';
import { evaluateAllSchemes } from '../engine/ruleEvaluator.js';
import type { NluService } from '../nlu/nluService.js';
import type { TtsService } from '../speech/ttsService.js';
import type { AwsRepository } from '../storage/awsRepository.js';
import { composeHumanAssistantReply } from './responseComposer.js';

export class ConversationService {
  constructor(
    private readonly repo: AwsRepository,
    private readonly nlu: NluService,
    private readonly tts: TtsService
  ) {}

  private buildPendingConfirmation(
    fieldKey: string,
    value: PrimitiveFieldValue,
    fieldMap: Map<string, FieldDefinition>
  ): PendingConfirmation | null {
    const def = fieldMap.get(fieldKey);
    if (!def || !def.requiresConfirmation || !def.confirmationPrompt) return null;
    const displayValue = String(value);
    return {
      id: crypto.randomUUID(),
      field: fieldKey,
      proposedValue: value,
      displayValue,
      prompt: {
        en: def.confirmationPrompt.en.replaceAll('{value}', displayValue),
        te: def.confirmationPrompt.te.replaceAll('{value}', displayValue),
        hi: def.confirmationPrompt.hi.replaceAll('{value}', displayValue),
      },
    };
  }

  async handleChatTurn(
    req: ChatTurnRequest,
    options: { synthesizeAudio?: boolean } = {}
  ): Promise<ChatTurnResponse> {
    const [fields, schemes] = await Promise.all([
      this.repo.getFieldSchema(),
      this.repo.getAllSchemes(),
    ]);
    const fieldMap = new Map(fields.map((f) => [f.key, f]));

    const existingSession = req.sessionId ? await this.repo.getSession(req.sessionId) : null;
    const isNewSession = !existingSession;
    const sessionId = existingSession?.sessionId ?? req.sessionId ?? crypto.randomUUID();
    const now = new Date().toISOString();

    const profile: CitizenProfile = { ...(existingSession?.profile ?? {}) };
    const confirmedFields: Record<string, boolean> = { ...(existingSession?.confirmedFields ?? {}) };
    let pendingConfirmations: PendingConfirmation[] = [
      ...(existingSession?.pendingConfirmations ?? []),
    ];
    let focusedCategories = [...(existingSession?.focusedCategories ?? [])];
    let focusedSchemeIds = [...(existingSession?.focusedSchemeIds ?? [])];
    const messages: ConversationMessage[] = [...(existingSession?.messages ?? [])];

    // Apply explicit UI button confirmations first if provided
    let hadCorrection = false;
    if (req.confirmations && req.confirmations.length > 0) {
      for (const c of req.confirmations) {
        if (c.accepted) {
          confirmedFields[c.field] = true;
          pendingConfirmations = pendingConfirmations.filter((p) => p.field !== c.field);
        } else {
          hadCorrection = true;
          pendingConfirmations = pendingConfirmations.filter((p) => p.field !== c.field);
          if (c.correctedValue !== undefined) {
            profile[c.field] = c.correctedValue;
            confirmedFields[c.field] = true;
          } else {
            delete profile[c.field];
            delete confirmedFields[c.field];
          }
        }
      }
    }

    // Apply direct structured profile patches (e.g. from quick chips or profile sidebar edit)
    if (req.profilePatch) {
      for (const [k, v] of Object.entries(req.profilePatch)) {
        if (v !== undefined) {
          profile[k] = v;
          confirmedFields[k] = true;
          pendingConfirmations = pendingConfirmations.filter((p) => p.field !== k);
        }
      }
    }

    // Run NLU extraction (AWS Bedrock when enabled, or Local Schema-Driven Multilingual NLU)
    const nluResult = await this.nlu.parseUserTurn({
      text: req.message,
      preferredLanguage: req.language ?? existingSession?.language,
      currentProfile: profile,
      fieldDefinitions: fields,
      schemes,
      pendingConfirmations,
      lastFollowUpField: existingSession?.followUpQuestion?.field ?? null,
    });

    const language: SupportedLanguage = nluResult.detectedLanguage ?? req.language ?? 'en';

    // Resolve conversational confirmation reply ("yes, correct" / "no, 3 acres")
    if (nluResult.confirmationResponse) {
      const cr = nluResult.confirmationResponse;
      pendingConfirmations = pendingConfirmations.filter((p) => p.field !== cr.field);
      if (cr.accepted) {
        confirmedFields[cr.field] = true;
      } else {
        hadCorrection = true;
        if (cr.correctedValue !== undefined) {
          profile[cr.field] = cr.correctedValue;
          confirmedFields[cr.field] = true;
        } else {
          delete profile[cr.field];
          delete confirmedFields[cr.field];
        }
      }
    }

    // Merge newly extracted fields
    for (const delta of nluResult.updates) {
      profile[delta.field] = delta.value;
      if (delta.needsConfirmation && req.inputModality === 'voice') {
        const pc = this.buildPendingConfirmation(delta.field, delta.value, fieldMap);
        if (pc) {
          pendingConfirmations = [
            ...pendingConfirmations.filter((p) => p.field !== delta.field),
            pc,
          ];
          confirmedFields[delta.field] = false;
        }
      } else if (delta.needsConfirmation && !confirmedFields[delta.field] && delta.field === 'totalLandAcres') {
        // Also confirm critical land acreage numbers extracted from free text ("You said you have 2 acres, correct?")
        const pc = this.buildPendingConfirmation(delta.field, delta.value, fieldMap);
        if (pc) {
          pendingConfirmations = [
            ...pendingConfirmations.filter((p) => p.field !== delta.field),
            pc,
          ];
          confirmedFields[delta.field] = false;
        }
      } else {
        confirmedFields[delta.field] = true;
      }
    }

    focusedCategories = Array.from(
      new Set([...focusedCategories, ...nluResult.focusedCategories])
    );
    focusedSchemeIds = Array.from(
      new Set([...focusedSchemeIds, ...nluResult.focusedSchemeIds])
    );

    const normalizedProfile = normalizeProfile(profile);

    // Deterministic Rule Engine Evaluation — ZERO AI involvement here
    const evaluations = evaluateAllSchemes(schemes, normalizedProfile);

    // Select next single follow-up question
    const followUp = selectNextFollowUpQuestion(
      evaluations,
      normalizedProfile,
      fields,
      language,
      focusedCategories,
      focusedSchemeIds
    );

    // Compose natural, human, emoji-free response
    const replyText = composeHumanAssistantReply({
      language,
      evaluations,
      pendingConfirmations,
      followUp,
      focusedCategories,
      focusedSchemeIds,
      extractedFieldKeys: nluResult.updates.map((u) => u.field),
      fieldMap,
      hadCorrection,
    });

    // Optional speech synthesis ONLY once all verification/confirmations are complete
    let audioBase64: string | undefined;
    let audioUrl: string | undefined;
    let audioMimeType: string | undefined;
    let ttsProvider: string | undefined;

    if (pendingConfirmations.length === 0 && (options.synthesizeAudio || req.inputModality === 'voice')) {
      const ttsRes = await this.tts.synthesize(replyText, language);
      audioBase64 = ttsRes.audioBase64;
      audioUrl = ttsRes.audioUrl;
      audioMimeType = ttsRes.mimeType;
      ttsProvider = ttsRes.provider;
    }

    const userMsg: ConversationMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text: req.message,
      language,
      timestamp: now,
      inputModality: req.inputModality ?? 'text',
      extractedUpdates: nluResult.updates,
    };

    const assistantMsg: ConversationMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      text: replyText,
      language,
      timestamp: new Date().toISOString(),
      inputModality: req.inputModality ?? 'text',
      pendingConfirmations: pendingConfirmations.length > 0 ? pendingConfirmations : undefined,
      audioUrl,
    };

    messages.push(userMsg, assistantMsg);

    const sessionRecord: SessionRecord = {
      sessionId,
      language,
      profile: normalizedProfile,
      confirmedFields,
      pendingConfirmations,
      focusedCategories,
      focusedSchemeIds,
      messages,
      evaluations,
      followUpQuestion: followUp,
      createdAt: existingSession?.createdAt ?? now,
      updatedAt: new Date().toISOString(),
    };

    await this.repo.saveSession(sessionRecord);
    await this.repo.recordTurnAnalytics({
      isNewSession,
      language,
      modality: req.inputModality ?? 'text',
      evaluations,
      focusedCategories,
    });

    return {
      sessionId,
      language,
      replyText,
      audioUrl,
      audioBase64,
      audioMimeType,
      ttsProvider,
      nluProvider: nluResult.provider,
      profile: normalizedProfile,
      confirmedFields,
      pendingConfirmations,
      followUpQuestion: followUp,
      evaluations,
      summary: {
        eligibleCount: evaluations.filter((e) => e.status === 'eligible').length,
        needsInfoCount: evaluations.filter((e) => e.status === 'needs_more_info').length,
        notEligibleCount: evaluations.filter((e) => e.status === 'not_eligible').length,
        blockedCount: evaluations.filter((e) => e.status === 'blocked_unverified').length,
      },
      messages,
    };
  }

  async updateProfileDirectly(params: {
    sessionId: string;
    patch: Record<string, PrimitiveFieldValue | null>;
    language?: SupportedLanguage;
  }): Promise<ChatTurnResponse> {
    const [fields, schemes] = await Promise.all([
      this.repo.getFieldSchema(),
      this.repo.getAllSchemes(),
    ]);
    const fieldMap = new Map(fields.map((f) => [f.key, f]));

    const existing = await this.repo.getSession(params.sessionId);
    const now = new Date().toISOString();
    const language: SupportedLanguage = params.language ?? existing?.language ?? 'en';
    const profile: CitizenProfile = { ...(existing?.profile ?? {}) };
    const confirmedFields: Record<string, boolean> = { ...(existing?.confirmedFields ?? {}) };
    let pendingConfirmations = [...(existing?.pendingConfirmations ?? [])];

    for (const [k, v] of Object.entries(params.patch)) {
      if (v === null || v === undefined) {
        delete profile[k];
        delete confirmedFields[k];
      } else {
        profile[k] = v;
        confirmedFields[k] = true;
      }
      pendingConfirmations = pendingConfirmations.filter((p) => p.field !== k);
    }

    // Re-sync derived fields when clearing primary ones
    if (params.patch.monthlyHouseholdIncome === null && params.patch.annualHouseholdIncome === undefined) {
      delete profile.annualHouseholdIncome;
    }
    if (params.patch.annualHouseholdIncome === null && params.patch.monthlyHouseholdIncome === undefined) {
      delete profile.monthlyHouseholdIncome;
    }

    const normalizedProfile = normalizeProfile(profile);
    const evaluations = evaluateAllSchemes(schemes, normalizedProfile);
    const followUp = selectNextFollowUpQuestion(
      evaluations,
      normalizedProfile,
      fields,
      language,
      existing?.focusedCategories ?? [],
      existing?.focusedSchemeIds ?? []
    );

    const summaryNote = Object.entries(params.patch)
      .filter(([, v]) => v !== null && v !== undefined)
      .map(([k, v]) => `${fieldMap.get(k)?.label[language] ?? k}: ${formatDisplayValue(k, v, fieldMap, language)}`)
      .join(', ');

    const replyText = composeHumanAssistantReply({
      language,
      evaluations,
      pendingConfirmations,
      followUp,
      focusedCategories: existing?.focusedCategories ?? [],
      focusedSchemeIds: existing?.focusedSchemeIds ?? [],
      extractedFieldKeys: Object.keys(params.patch),
      fieldMap,
      hadCorrection: Boolean(summaryNote),
    });

    const sessionRecord: SessionRecord = {
      sessionId: params.sessionId,
      language,
      profile: normalizedProfile,
      confirmedFields,
      pendingConfirmations,
      focusedCategories: existing?.focusedCategories ?? [],
      focusedSchemeIds: existing?.focusedSchemeIds ?? [],
      messages: existing?.messages ?? [],
      evaluations,
      followUpQuestion: followUp,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await this.repo.saveSession(sessionRecord);

    return {
      sessionId: params.sessionId,
      language,
      replyText,
      profile: normalizedProfile,
      confirmedFields,
      pendingConfirmations,
      followUpQuestion: followUp,
      evaluations,
      summary: {
        eligibleCount: evaluations.filter((e) => e.status === 'eligible').length,
        needsInfoCount: evaluations.filter((e) => e.status === 'needs_more_info').length,
        notEligibleCount: evaluations.filter((e) => e.status === 'not_eligible').length,
        blockedCount: evaluations.filter((e) => e.status === 'blocked_unverified').length,
      },
      messages: sessionRecord.messages,
    };
  }
}

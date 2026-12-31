import {
  ChatTurnRequestSchema,
  EvaluateRequestSchema,
  ProfileUpdateRequestSchema,
  SUPPORTED_LANGUAGES,
  SchemeDefinitionSchema,
  SchemeVerificationPatchSchema,
  VoiceSynthesizeRequestSchema,
  type SupportedLanguage,
} from '@gsa/shared';
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config/env.js';
import { evaluateAllSchemes } from '../engine/ruleEvaluator.js';
import type { ConversationService } from '../services/conversationService.js';
import type { AsrService } from '../speech/asrService.js';
import type { TtsService } from '../speech/ttsService.js';
import type { AwsRepository } from '../storage/awsRepository.js';
import type { TranslateService } from '../translation/translateService.js';

export interface RouteDependencies {
  config: AppConfig;
  repo: AwsRepository;
  conversation: ConversationService;
  asr: AsrService;
  tts: TtsService;
  translator: TranslateService;
}

function isValidAdminPasscode(provided: unknown, expected: string): boolean {
  if (typeof provided !== 'string' || !provided || !expected) return false;
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function registerApiRoutes(
  app: FastifyInstance,
  deps: RouteDependencies
): Promise<void> {
  app.get('/api/health', async () => {
    const schemes = await deps.repo.getAllSchemes();
    const fields = await deps.repo.getFieldSchema();
    const verifiedCount = schemes.filter((s) => (s.verificationStatus ?? 'unverified') === 'verified').length;
    const unverifiedCount = schemes.length - verifiedCount;
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      awsMode: deps.config.awsMode,
      storageMode: deps.repo.getStorageMode(),
      region: deps.config.awsRegion,
      catalog: {
        schemesCount: schemes.length,
        verifiedSchemesCount: verifiedCount,
        unverifiedSchemesCount: unverifiedCount,
        fieldsCount: fields.length,
      },
      services: {
        dynamodb:
          deps.repo.getStorageMode() === 'aws'
            ? 'aws-cloud'
            : deps.repo.getStorageMode() === 'local-aws-emulators'
              ? deps.config.dynamodbEndpoint
              : 'local-file-store',
        s3:
          deps.repo.getStorageMode() === 'aws'
            ? deps.config.s3Bucket
            : deps.repo.getStorageMode() === 'local-aws-emulators'
              ? deps.config.s3Endpoint
              : 'bundled-data-dir',
        bedrock: deps.config.useBedrock,
        transcribe: deps.config.useTranscribe,
        serverAsrAvailable: deps.asr.isServerAsrSafe(),
        polly: deps.config.usePolly,
        translate: deps.config.useTranslate,
      },
    };
  });

  app.get('/api/schema/fields', async () => {
    const fields = await deps.repo.getFieldSchema();
    return { fields };
  });

  app.get<{
    Querystring: {
      jurisdiction?: string;
      category?: string;
      verificationStatus?: string;
      search?: string;
    };
  }>('/api/schemes', async (request) => {
    let schemes = await deps.repo.getAllSchemes();
    const { jurisdiction, category, verificationStatus, search } = request.query;

    if (jurisdiction && jurisdiction !== 'all') {
      schemes = schemes.filter((s) => s.jurisdiction === jurisdiction);
    }
    if (category && category !== 'all') {
      schemes = schemes.filter((s) => s.category === category);
    }
    if (verificationStatus && verificationStatus !== 'all') {
      schemes = schemes.filter(
        (s) => (s.verificationStatus ?? 'unverified') === verificationStatus
      );
    }
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      schemes = schemes.filter(
        (s) =>
          s.id.toLowerCase().includes(q) ||
          s.name.en.toLowerCase().includes(q) ||
          s.name.te.toLowerCase().includes(q) ||
          s.name.hi.toLowerCase().includes(q) ||
          s.shortDescription.en.toLowerCase().includes(q) ||
          s.shortDescription.te.toLowerCase().includes(q) ||
          s.shortDescription.hi.toLowerCase().includes(q) ||
          s.targetTags.some((t) => t.toLowerCase().includes(q))
      );
    }

    return { schemes, count: schemes.length };
  });

  app.get<{ Params: { id: string } }>('/api/schemes/:id', async (request, reply) => {
    const scheme = await deps.repo.getSchemeById(request.params.id);
    if (!scheme) {
      return reply.status(404).send({ error: 'Scheme not found' });
    }
    return { scheme };
  });

  app.post('/api/schemes', async (request, reply) => {
    const passcode = request.headers['x-admin-passcode'];
    if (!isValidAdminPasscode(passcode, deps.config.adminPasscode)) {
      return reply.status(401).send({ error: 'Invalid or missing admin passcode' });
    }

    const parsed = SchemeDefinitionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid scheme definition payload',
        details: parsed.error.flatten(),
      });
    }

    // Fail-closed rule safety: newly authored schemes default to 'unverified' unless explicitly marked
    const verificationStatus = parsed.data.verificationStatus ?? 'unverified';
    const scheme = {
      ...parsed.data,
      verificationStatus,
      verifiedAt:
        verificationStatus === 'verified'
          ? parsed.data.verifiedAt ?? new Date().toISOString()
          : undefined,
      verifiedBy:
        verificationStatus === 'verified'
          ? parsed.data.verifiedBy ?? 'Admin Reviewer'
          : parsed.data.verifiedBy,
    };

    await deps.repo.saveScheme(scheme);
    return reply.status(201).send({ saved: true, scheme });
  });

  app.patch<{ Params: { id: string } }>(
    '/api/schemes/:id/verification',
    async (request, reply) => {
      const passcode = request.headers['x-admin-passcode'];
      if (!isValidAdminPasscode(passcode, deps.config.adminPasscode)) {
        return reply.status(401).send({ error: 'Invalid or missing admin passcode' });
      }

      const parsed = SchemeVerificationPatchSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Invalid verification update payload',
          details: parsed.error.flatten(),
        });
      }

      const updated = await deps.repo.updateSchemeVerification(request.params.id, parsed.data);
      if (!updated) {
        return reply.status(404).send({ error: 'Scheme not found' });
      }

      return { updated: true, scheme: updated };
    }
  );

  app.delete<{ Params: { id: string } }>('/api/schemes/:id', async (request, reply) => {
    const passcode = request.headers['x-admin-passcode'];
    if (!isValidAdminPasscode(passcode, deps.config.adminPasscode)) {
      return reply.status(401).send({ error: 'Invalid or missing admin passcode' });
    }

    const deleted = await deps.repo.deleteScheme(request.params.id);
    if (!deleted) {
      return reply.status(404).send({ error: 'Scheme not found' });
    }
    return { deleted: true, schemeId: request.params.id };
  });

  app.post('/api/admin/auth/verify', async (request, reply) => {
    const passcode = request.headers['x-admin-passcode'];
    if (!isValidAdminPasscode(passcode, deps.config.adminPasscode)) {
      return reply.status(401).send({ authorized: false, error: 'Invalid admin passcode' });
    }
    return { authorized: true };
  });

  app.post<{ Querystring: { audio?: string } }>('/api/chat', async (request, reply) => {
    const parsed = ChatTurnRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten(),
      });
    }

    const synthesizeAudio = request.query.audio === 'true';
    const result = await deps.conversation.handleChatTurn(parsed.data, { synthesizeAudio });
    return result;
  });

  app.post('/api/evaluate', async (request, reply) => {
    const parsed = EvaluateRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid profile evaluation payload',
        details: parsed.error.flatten(),
      });
    }
    const schemes = await deps.repo.getAllSchemes();
    const evaluations = evaluateAllSchemes(schemes, parsed.data.profile);
    return {
      evaluations,
      summary: {
        eligibleCount: evaluations.filter((e) => e.status === 'eligible').length,
        needsInfoCount: evaluations.filter((e) => e.status === 'needs_more_info').length,
        notEligibleCount: evaluations.filter((e) => e.status === 'not_eligible').length,
        blockedCount: evaluations.filter((e) => e.status === 'blocked_unverified').length,
      },
    };
  });

  app.get<{ Params: { sessionId: string } }>('/api/sessions/:sessionId', async (request, reply) => {
    const session = await deps.repo.getSession(request.params.sessionId);
    if (!session) {
      return reply.status(404).send({ error: 'Session not found' });
    }
    return session;
  });

  app.patch<{ Params: { sessionId: string } }>(
    '/api/sessions/:sessionId/profile',
    async (request, reply) => {
      const parsed = ProfileUpdateRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'Invalid profile update payload' });
      }
      const res = await deps.conversation.updateProfileDirectly({
        sessionId: request.params.sessionId,
        patch: parsed.data.profile,
        language: parsed.data.language,
      });
      return res;
    }
  );

  app.post('/api/voice/synthesize', async (request, reply) => {
    const parsed = VoiceSynthesizeRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid synthesis request' });
    }
    const res = await deps.tts.synthesize(parsed.data.text, parsed.data.language);
    return res;
  });

  app.post('/api/translate', async (request, reply) => {
    const body = request.body as {
      text?: string;
      sourceLang?: SupportedLanguage;
      targetLang?: SupportedLanguage;
    };
    if (
      !body?.text?.trim() ||
      !SUPPORTED_LANGUAGES.includes(body.sourceLang as SupportedLanguage) ||
      !SUPPORTED_LANGUAGES.includes(body.targetLang as SupportedLanguage)
    ) {
      return reply.status(400).send({ error: 'Invalid translation request' });
    }
    return await deps.translator.translateText(body.text, body.sourceLang!, body.targetLang!);
  });

  app.post('/api/voice/transcribe', async (request, reply) => {
    const file = await request.file();
    if (!file) {
      return reply.status(400).send({ error: 'Audio file upload is required' });
    }
    const audioBuffer = await file.toBuffer();
    const fields = file.fields as Record<string, { value?: string } | undefined>;
    const rawLang = fields.language?.value;
    const languageHint = SUPPORTED_LANGUAGES.includes(rawLang as SupportedLanguage)
      ? (rawLang as SupportedLanguage)
      : 'en';

    let transcription;
    try {
      transcription = await deps.asr.transcribeAudio({
        audioBuffer,
        mimeType: file.mimetype,
        languageHint,
      });
    } catch (err) {
      return reply.status(503).send({
        error:
          err instanceof Error
            ? err.message
            : 'Speech transcription service failed temporarily. Please try again.',
      });
    }
    return transcription;
  });

  app.post('/api/voice/turn', async (request, reply) => {
    const file = await request.file();
    if (!file) {
      return reply.status(400).send({ error: 'Audio file upload is required' });
    }
    const audioBuffer = await file.toBuffer();
    const fields = file.fields as Record<string, { value?: string } | undefined>;
    const rawLang = fields.language?.value;
    const languageHint = SUPPORTED_LANGUAGES.includes(rawLang as SupportedLanguage)
      ? (rawLang as SupportedLanguage)
      : undefined;
    const sessionId = fields.sessionId?.value || undefined;

    let transcription;
    try {
      transcription = await deps.asr.transcribeAudio({
        audioBuffer,
        mimeType: file.mimetype,
        languageHint: languageHint ?? 'en',
      });
    } catch (err) {
      return reply.status(503).send({
        error:
          err instanceof Error
            ? err.message
            : 'Speech transcription service failed temporarily. Please try again.',
      });
    }

    if (!transcription.transcript) {
      return reply.status(422).send({
        error:
          'Could not transcribe clear speech from the recording. Please speak clearly and try again.',
        transcription,
      });
    }

    const turnResult = await deps.conversation.handleChatTurn(
      {
        sessionId,
        message: transcription.transcript,
        language: languageHint ?? transcription.detectedLanguage,
        inputModality: 'voice',
      },
      { synthesizeAudio: true }
    );

    return {
      transcription,
      ...turnResult,
    };
  });

  app.get('/api/admin/analytics', async (request, reply) => {
    const rawPasscode =
      request.headers['x-admin-passcode'] ?? (request.query as { passcode?: string }).passcode;
    if (deps.config.requireAnalyticsAuth) {
      if (!isValidAdminPasscode(rawPasscode, deps.config.adminPasscode)) {
        return reply.status(401).send({ error: 'Invalid or missing admin passcode' });
      }
    } else if (
      rawPasscode !== undefined &&
      rawPasscode !== '' &&
      !isValidAdminPasscode(rawPasscode, deps.config.adminPasscode)
    ) {
      return reply.status(401).send({ error: 'Invalid admin passcode' });
    }
    const summary = await deps.repo.getAnalyticsSummary();
    return summary;
  });
}

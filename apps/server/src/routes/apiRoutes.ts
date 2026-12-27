import {
  ChatTurnRequestSchema,
  ProfileUpdateRequestSchema,
  SUPPORTED_LANGUAGES,
  VoiceSynthesizeRequestSchema,
  type PrimitiveFieldValue,
  type SchemeDefinition,
  type SupportedLanguage,
} from '@gsa/shared';
import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config/env.js';
import { evaluateAllSchemes } from '../engine/ruleEvaluator.js';
import type { ConversationService } from '../services/conversationService.js';
import type { AsrService } from '../speech/asrService.js';
import type { TtsService } from '../speech/ttsService.js';
import type { AwsRepository } from '../storage/awsRepository.js';

export interface RouteDependencies {
  config: AppConfig;
  repo: AwsRepository;
  conversation: ConversationService;
  asr: AsrService;
  tts: TtsService;
}

export async function registerApiRoutes(
  app: FastifyInstance,
  deps: RouteDependencies
): Promise<void> {
  app.get('/api/health', async () => {
    const schemes = await deps.repo.getAllSchemes();
    const fields = await deps.repo.getFieldSchema();
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      awsMode: deps.config.awsMode,
      region: deps.config.awsRegion,
      catalog: {
        schemesCount: schemes.length,
        fieldsCount: fields.length,
      },
      services: {
        dynamodb: deps.config.awsMode === 'local' ? deps.config.dynamodbEndpoint : 'aws-cloud',
        s3: deps.config.awsMode === 'local' ? deps.config.s3Endpoint : deps.config.s3Bucket,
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
    Querystring: { jurisdiction?: string; category?: string; search?: string };
  }>('/api/schemes', async (request) => {
    let schemes = await deps.repo.getAllSchemes();
    const { jurisdiction, category, search } = request.query;

    if (jurisdiction && jurisdiction !== 'all') {
      schemes = schemes.filter((s) => s.jurisdiction === jurisdiction);
    }
    if (category && category !== 'all') {
      schemes = schemes.filter((s) => s.category === category);
    }
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      schemes = schemes.filter(
        (s) =>
          s.name.en.toLowerCase().includes(q) ||
          s.name.te.toLowerCase().includes(q) ||
          s.name.hi.toLowerCase().includes(q) ||
          s.shortDescription.en.toLowerCase().includes(q) ||
          s.targetTags.some((t) => t.toLowerCase().includes(q))
      );
    }

    return { schemes, count: schemes.length };
  });

  app.get<{ Params: { id: string } }>('/api/schemes/:id', async (request, reply) => {
    const schemes = await deps.repo.getAllSchemes();
    const scheme = schemes.find((s) => s.id === request.params.id);
    if (!scheme) {
      return reply.status(404).send({ error: 'Scheme not found' });
    }
    return { scheme };
  });

  app.post('/api/schemes', async (request, reply) => {
    const passcode = request.headers['x-admin-passcode'];
    if (passcode !== deps.config.adminPasscode) {
      return reply.status(401).send({ error: 'Invalid admin passcode' });
    }

    const body = request.body as SchemeDefinition;
    if (!body?.id || !body?.name?.en || !body?.eligibilityRule || !body?.officialSourceUrl) {
      return reply.status(400).send({ error: 'Invalid scheme definition payload' });
    }

    await deps.repo.saveScheme(body);
    return reply.status(201).send({ saved: true, scheme: body });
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
    const body = request.body as { profile?: Record<string, PrimitiveFieldValue> };
    if (!body || typeof body.profile !== 'object') {
      return reply.status(400).send({ error: 'Profile object is required' });
    }
    const schemes = await deps.repo.getAllSchemes();
    const evaluations = evaluateAllSchemes(schemes, body.profile);
    return {
      evaluations,
      summary: {
        eligibleCount: evaluations.filter((e) => e.status === 'eligible').length,
        needsInfoCount: evaluations.filter((e) => e.status === 'needs_more_info').length,
        notEligibleCount: evaluations.filter((e) => e.status === 'not_eligible').length,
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
        error: 'Could not transcribe clear speech from the recording. Please speak clearly and try again.',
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
    const passcode = request.headers['x-admin-passcode'] ?? (request.query as { passcode?: string }).passcode;
    if (passcode && passcode !== deps.config.adminPasscode) {
      return reply.status(401).send({ error: 'Invalid admin passcode' });
    }
    const summary = await deps.repo.getAnalyticsSummary();
    return summary;
  });
}

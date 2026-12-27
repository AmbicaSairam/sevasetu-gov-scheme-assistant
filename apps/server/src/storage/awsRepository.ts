import { PutMetricDataCommand } from '@aws-sdk/client-cloudwatch';
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  GetCommand,
  PutCommand,
  ScanCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type {
  AdminAnalyticsSummary,
  FieldDefinition,
  SchemeDefinition,
  SchemeEvaluationResult,
  SessionRecord,
  SupportedLanguage,
} from '@gsa/shared';
import type { AwsClientRegistry } from '../config/awsClients.js';
import type { AppConfig } from '../config/env.js';

export class AwsRepository {
  private cachedFields: FieldDefinition[] = [];
  private cachedSchemes: SchemeDefinition[] = [];
  private memoryFallbackMode = false;

  // In-memory store used only when AWS storage endpoints are absent (e.g., Render preview without AWS keys)
  private readonly memSessions = new Map<string, SessionRecord>();
  private readonly memStats = {
    totalSessions: 0,
    totalTurns: 0,
    voiceTurns: 0,
    textTurns: 0,
    lang: { en: 0, te: 0, hi: 0 },
    outcomes: { eligible: 0, needsMoreInfo: 0, notEligible: 0 },
    schemes: new Map<
      string,
      {
        schemeId: string;
        schemeName: AdminAnalyticsSummary['topQueriedSchemes'][number]['schemeName'];
        jurisdiction: AdminAnalyticsSummary['topQueriedSchemes'][number]['jurisdiction'];
        category: string;
        queryCount: number;
        eligibleCount: number;
        notEligibleCount: number;
      }
    >(),
    recentActivity: [] as AdminAnalyticsSummary['recentActivity'],
  };

  constructor(
    private readonly config: AppConfig,
    private readonly clients: AwsClientRegistry
  ) {}

  setInitialCatalog(fields: FieldDefinition[], schemes: SchemeDefinition[]): void {
    this.cachedFields = fields;
    this.cachedSchemes = schemes;
  }

  setMemoryFallbackMode(enabled: boolean): void {
    this.memoryFallbackMode = enabled;
  }

  async getFieldSchema(): Promise<FieldDefinition[]> {
    if (!this.memoryFallbackMode) {
      try {
        const resp = await this.clients.s3.send(
          new GetObjectCommand({
            Bucket: this.config.s3Bucket,
            Key: 'datasets/field-schema.json',
          })
        );
        if (resp.Body) {
          const str = await resp.Body.transformToString();
          const parsed = JSON.parse(str) as { fields: FieldDefinition[] };
          this.cachedFields = parsed.fields;
          return parsed.fields;
        }
      } catch {
        // Fallback to initial loaded catalog
      }
    }
    return this.cachedFields;
  }

  async getAllSchemes(): Promise<SchemeDefinition[]> {
    if (!this.memoryFallbackMode) {
      try {
        const res = await this.clients.dynamoDoc.send(
          new ScanCommand({
            TableName: this.config.schemesTable,
          })
        );
        if (res.Items && res.Items.length > 0) {
          const schemes = res.Items.map((item) => {
            const { schemeId: _s, updatedAt: _u, ...rest } = item;
            return rest as SchemeDefinition;
          }).sort((a, b) => a.id.localeCompare(b.id));
          this.cachedSchemes = schemes;
          return schemes;
        }
      } catch {
        // Fallback to cached schemes
      }
    }
    return this.cachedSchemes;
  }

  async saveScheme(scheme: SchemeDefinition): Promise<void> {
    if (!this.memoryFallbackMode) {
      await this.clients.dynamoDoc.send(
        new PutCommand({
          TableName: this.config.schemesTable,
          Item: {
            schemeId: scheme.id,
            ...scheme,
            updatedAt: new Date().toISOString(),
          },
        })
      );

      await this.clients.s3.send(
        new PutObjectCommand({
          Bucket: this.config.s3Bucket,
          Key: `datasets/custom/${scheme.id}.json`,
          Body: JSON.stringify(scheme, null, 2),
          ContentType: 'application/json',
        })
      );
    }

    const existingIdx = this.cachedSchemes.findIndex((s) => s.id === scheme.id);
    if (existingIdx >= 0) {
      this.cachedSchemes[existingIdx] = scheme;
    } else {
      this.cachedSchemes.push(scheme);
    }
  }

  async getSession(sessionId: string): Promise<SessionRecord | null> {
    if (this.memoryFallbackMode) {
      return this.memSessions.get(sessionId) ?? null;
    }
    const res = await this.clients.dynamoDoc.send(
      new GetCommand({
        TableName: this.config.sessionsTable,
        Key: { sessionId },
      })
    );
    return (res.Item as SessionRecord | undefined) ?? null;
  }

  async saveSession(session: SessionRecord): Promise<void> {
    this.memSessions.set(session.sessionId, session);
    if (this.memoryFallbackMode) return;

    await this.clients.dynamoDoc.send(
      new PutCommand({
        TableName: this.config.sessionsTable,
        Item: session,
      })
    );
  }

  async uploadAudioAsset(
    key: string,
    buffer: Buffer,
    contentType: string
  ): Promise<{ s3Key: string; presignedUrl: string }> {
    if (this.memoryFallbackMode) {
      throw new Error('S3 storage inactive in memory fallback mode');
    }

    await this.clients.s3.send(
      new PutObjectCommand({
        Bucket: this.config.s3Bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      })
    );

    const presignedUrl = await getSignedUrl(
      this.clients.s3,
      new GetObjectCommand({
        Bucket: this.config.s3Bucket,
        Key: key,
      }),
      { expiresIn: 3600 }
    );

    return { s3Key: key, presignedUrl };
  }

  async recordTurnAnalytics(params: {
    isNewSession: boolean;
    language: SupportedLanguage;
    modality: 'text' | 'voice';
    evaluations: SchemeEvaluationResult[];
    focusedCategories: string[];
  }): Promise<void> {
    const eligibleCount = params.evaluations.filter((e) => e.status === 'eligible').length;
    const needsInfoCount = params.evaluations.filter((e) => e.status === 'needs_more_info').length;
    const notEligibleCount = params.evaluations.filter((e) => e.status === 'not_eligible').length;

    const relevantSchemes = params.evaluations.filter(
      (e) =>
        e.status === 'eligible' ||
        (e.status === 'needs_more_info' && e.matchScore > 0) ||
        params.focusedCategories.includes(e.category)
    );
    const toTrack =
      relevantSchemes.length > 0 ? relevantSchemes.slice(0, 8) : params.evaluations.slice(0, 4);

    const eventEntry = {
      timestamp: new Date().toISOString(),
      language: params.language,
      modality: params.modality,
      eligibleFound: eligibleCount,
    };

    if (this.memoryFallbackMode) {
      if (params.isNewSession) this.memStats.totalSessions += 1;
      this.memStats.totalTurns += 1;
      if (params.modality === 'voice') this.memStats.voiceTurns += 1;
      else this.memStats.textTurns += 1;
      this.memStats.lang[params.language] += 1;
      this.memStats.outcomes.eligible += eligibleCount;
      this.memStats.outcomes.needsMoreInfo += needsInfoCount;
      this.memStats.outcomes.notEligible += notEligibleCount;

      for (const ev of toTrack) {
        const cur = this.memStats.schemes.get(ev.schemeId) ?? {
          schemeId: ev.schemeId,
          schemeName: ev.schemeName,
          jurisdiction: ev.jurisdiction,
          category: ev.category,
          queryCount: 0,
          eligibleCount: 0,
          notEligibleCount: 0,
        };
        cur.queryCount += 1;
        if (ev.status === 'eligible') cur.eligibleCount += 1;
        if (ev.status === 'not_eligible') cur.notEligibleCount += 1;
        this.memStats.schemes.set(ev.schemeId, cur);
      }

      this.memStats.recentActivity = [eventEntry, ...this.memStats.recentActivity].slice(0, 25);
      return;
    }

    const langField = `lang_${params.language}`;
    const modField = params.modality === 'voice' ? 'voiceTurns' : 'textTurns';

    await this.clients.dynamoDoc.send(
      new UpdateCommand({
        TableName: this.config.analyticsTable,
        Key: { metricKey: 'GLOBAL_STATS' },
        UpdateExpression: `ADD totalSessions :newSess, totalTurns :one, ${modField} :one, ${langField} :one, outcomeEligible :el, outcomeNeedsInfo :ni, outcomeNotEligible :ne`,
        ExpressionAttributeValues: {
          ':newSess': params.isNewSession ? 1 : 0,
          ':one': 1,
          ':el': eligibleCount,
          ':ni': needsInfoCount,
          ':ne': notEligibleCount,
        },
      })
    );

    for (const ev of toTrack) {
      await this.clients.dynamoDoc.send(
        new UpdateCommand({
          TableName: this.config.analyticsTable,
          Key: { metricKey: `SCHEME#${ev.schemeId}` },
          UpdateExpression:
            'SET schemeId = :sid, schemeName = :sname, jurisdiction = :jur, category = :cat ADD queryCount :one, eligibleCount :ec, notEligibleCount :nec',
          ExpressionAttributeValues: {
            ':sid': ev.schemeId,
            ':sname': ev.schemeName,
            ':jur': ev.jurisdiction,
            ':cat': ev.category,
            ':one': 1,
            ':ec': ev.status === 'eligible' ? 1 : 0,
            ':nec': ev.status === 'not_eligible' ? 1 : 0,
          },
        })
      );
    }

    const existingEvents = await this.clients.dynamoDoc.send(
      new GetCommand({
        TableName: this.config.analyticsTable,
        Key: { metricKey: 'RECENT_EVENTS' },
      })
    );
    const prevList =
      ((existingEvents.Item as { events?: Array<typeof eventEntry> } | undefined)?.events ?? []);
    const nextList = [eventEntry, ...prevList].slice(0, 25);

    await this.clients.dynamoDoc.send(
      new PutCommand({
        TableName: this.config.analyticsTable,
        Item: {
          metricKey: 'RECENT_EVENTS',
          events: nextList,
        },
      })
    );

    if (this.config.useCloudWatch) {
      try {
        await this.clients.cloudWatch.send(
          new PutMetricDataCommand({
            Namespace: 'GovSchemeAssistant',
            MetricData: [
              {
                MetricName: 'ConversationTurns',
                Value: 1,
                Unit: 'Count',
                Dimensions: [
                  { Name: 'Language', Value: params.language },
                  { Name: 'Modality', Value: params.modality },
                ],
              },
              {
                MetricName: 'EligibleSchemesMatched',
                Value: eligibleCount,
                Unit: 'Count',
              },
            ],
          })
        );
      } catch {
        // Non-blocking telemetry
      }
    }
  }

  async getAnalyticsSummary(): Promise<AdminAnalyticsSummary> {
    if (this.memoryFallbackMode) {
      const catTotals = new Map<string, number>();
      const topQueriedSchemes = Array.from(this.memStats.schemes.values())
        .map((s) => {
          catTotals.set(s.category, (catTotals.get(s.category) ?? 0) + s.queryCount);
          return {
            schemeId: s.schemeId,
            schemeName: s.schemeName,
            jurisdiction: s.jurisdiction,
            queryCount: s.queryCount,
            eligibleCount: s.eligibleCount,
            notEligibleCount: s.notEligibleCount,
          };
        })
        .sort((a, b) => b.queryCount - a.queryCount)
        .slice(0, 10);

      const topCategories = Array.from(catTotals.entries())
        .map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count);

      return {
        totalSessions: this.memStats.totalSessions,
        totalTurns: this.memStats.totalTurns,
        voiceTurns: this.memStats.voiceTurns,
        textTurns: this.memStats.textTurns,
        languageBreakdown: { ...this.memStats.lang },
        outcomeBreakdown: { ...this.memStats.outcomes },
        topQueriedSchemes,
        topCategories,
        recentActivity: this.memStats.recentActivity,
        awsStatus: {
          mode: this.config.awsMode,
          region: this.config.awsRegion,
          services: {
            dynamodb: {
              configured: false,
              provider: 'In-Memory Cloud Preview Store (Set AWS_MODE=aws for Amazon DynamoDB)',
            },
            s3: {
              configured: false,
              provider: 'Bundled JSON Catalog (Set AWS_MODE=aws for Amazon S3)',
            },
            bedrock: {
              configured: this.config.useBedrock,
              provider: this.config.useBedrock
                ? `Amazon Bedrock (${this.config.bedrockModelId})`
                : 'Dynamic Schema Multilingual NLU',
            },
            transcribe: {
              configured: this.config.useTranscribe,
              provider: this.config.useTranscribe
                ? 'Amazon Transcribe (en-IN / te-IN / hi-IN)'
                : `Local Whisper ASR (${this.config.localAsrEngine})`,
            },
            polly: {
              configured: this.config.usePolly,
              provider: this.config.usePolly
                ? 'Amazon Polly (en-IN / hi-IN) + Neural Telugu'
                : `Neural TTS (${this.config.localTtsEngine})`,
            },
            translate: {
              configured: this.config.useTranslate,
              provider: this.config.useTranslate
                ? 'Amazon Translate (en / te / hi)'
                : 'Multilingual Dataset Localization',
            },
          },
        },
      };
    }

    const scan = await this.clients.dynamoDoc.send(
      new ScanCommand({
        TableName: this.config.analyticsTable,
      })
    );

    const items = scan.Items ?? [];
    const globalItem = items.find((i) => i.metricKey === 'GLOBAL_STATS') ?? {};
    const eventsItem = items.find((i) => i.metricKey === 'RECENT_EVENTS') ?? {};
    const schemeItems = items.filter(
      (i) => typeof i.metricKey === 'string' && i.metricKey.startsWith('SCHEME#')
    );

    const categoryTotals = new Map<string, number>();
    const topQueriedSchemes = schemeItems
      .map((s) => {
        const cat = String(s.category ?? 'other');
        const qCount = Number(s.queryCount ?? 0);
        categoryTotals.set(cat, (categoryTotals.get(cat) ?? 0) + qCount);
        return {
          schemeId: String(s.schemeId),
          schemeName: s.schemeName,
          jurisdiction: s.jurisdiction,
          queryCount: qCount,
          eligibleCount: Number(s.eligibleCount ?? 0),
          notEligibleCount: Number(s.notEligibleCount ?? 0),
        };
      })
      .sort((a, b) => b.queryCount - a.queryCount)
      .slice(0, 10);

    const topCategories = Array.from(categoryTotals.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);

    return {
      totalSessions: Number(globalItem.totalSessions ?? 0),
      totalTurns: Number(globalItem.totalTurns ?? 0),
      voiceTurns: Number(globalItem.voiceTurns ?? 0),
      textTurns: Number(globalItem.textTurns ?? 0),
      languageBreakdown: {
        en: Number(globalItem.lang_en ?? 0),
        te: Number(globalItem.lang_te ?? 0),
        hi: Number(globalItem.lang_hi ?? 0),
      },
      outcomeBreakdown: {
        eligible: Number(globalItem.outcomeEligible ?? 0),
        needsMoreInfo: Number(globalItem.outcomeNeedsInfo ?? 0),
        notEligible: Number(globalItem.outcomeNotEligible ?? 0),
      },
      topQueriedSchemes,
      topCategories,
      recentActivity: (eventsItem.events as AdminAnalyticsSummary['recentActivity']) ?? [],
      awsStatus: {
        mode: this.config.awsMode,
        region: this.config.awsRegion,
        services: {
          dynamodb: {
            configured: true,
            provider:
              this.config.awsMode === 'local'
                ? `DynamoDB Local (${this.config.dynamodbEndpoint})`
                : 'Amazon DynamoDB',
          },
          s3: {
            configured: true,
            provider:
              this.config.awsMode === 'local'
                ? `S3 Local (${this.config.s3Endpoint})`
                : 'Amazon S3',
          },
          bedrock: {
            configured: this.config.useBedrock,
            provider: this.config.useBedrock
              ? `Amazon Bedrock (${this.config.bedrockModelId})`
              : 'Dynamic Schema Multilingual NLU (Local)',
          },
          transcribe: {
            configured: this.config.useTranscribe,
            provider: this.config.useTranscribe
              ? 'Amazon Transcribe (en-IN / te-IN / hi-IN)'
              : `Local Whisper ASR (${this.config.localAsrEngine})`,
          },
          polly: {
            configured: this.config.usePolly,
            provider: this.config.usePolly
              ? 'Amazon Polly (en-IN / hi-IN) + Neural Telugu'
              : `Local Neural TTS (${this.config.localTtsEngine})`,
          },
          translate: {
            configured: this.config.useTranslate,
            provider: this.config.useTranslate
              ? 'Amazon Translate (en / te / hi)'
              : 'Multilingual Dataset Localization',
          },
        },
      },
    };
  }
}

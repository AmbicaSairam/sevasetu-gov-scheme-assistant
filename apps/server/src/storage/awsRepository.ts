import { PutMetricDataCommand } from '@aws-sdk/client-cloudwatch';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  ScanCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminAnalyticsSummary,
  FieldDefinition,
  SchemeDefinition,
  SchemeEvaluationResult,
  SessionRecord,
  SupportedLanguage,
  VerificationStatus,
} from '@gsa/shared';
import type { AwsClientRegistry } from '../config/awsClients.js';
import type { AppConfig } from '../config/env.js';

interface PersistedLocalStore {
  customSchemes: SchemeDefinition[];
  deletedSchemeIds: string[];
  sessions: Record<string, SessionRecord>;
  stats: {
    totalSessions: number;
    totalTurns: number;
    voiceTurns: number;
    textTurns: number;
    lang: Record<SupportedLanguage, number>;
    outcomes: {
      eligible: number;
      needsMoreInfo: number;
      notEligible: number;
      blocked: number;
    };
    schemes: Record<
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
    >;
    recentActivity: AdminAnalyticsSummary['recentActivity'];
  };
}

export class AwsRepository {
  private cachedFields: FieldDefinition[] = [];
  private cachedSchemes: SchemeDefinition[] = [];
  private memoryFallbackMode = false;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly memSessions = new Map<string, SessionRecord>();
  private readonly memSchemeOverrides = new Map<string, SchemeDefinition>();
  private readonly memDeletedIds = new Set<string>();
  private readonly memStats = {
    totalSessions: 0,
    totalTurns: 0,
    voiceTurns: 0,
    textTurns: 0,
    lang: { en: 0, te: 0, hi: 0 },
    outcomes: { eligible: 0, needsMoreInfo: 0, notEligible: 0, blocked: 0 },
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
    if (enabled && this.config.persistLocalFallback) {
      this.hydrateLocalStore();
    }
  }

  getStorageMode(): 'aws' | 'local-aws-emulators' | 'local-file' {
    if (!this.memoryFallbackMode) {
      return this.config.awsMode === 'aws' ? 'aws' : 'local-aws-emulators';
    }
    return 'local-file';
  }

  private hydrateLocalStore(): void {
    try {
      if (!fs.existsSync(this.config.localStorePath)) return;
      const raw = fs.readFileSync(this.config.localStorePath, 'utf-8');
      const data = JSON.parse(raw) as Partial<PersistedLocalStore>;

      if (Array.isArray(data.deletedSchemeIds)) {
        data.deletedSchemeIds.forEach((id) => this.memDeletedIds.add(id));
      }
      if (Array.isArray(data.customSchemes)) {
        for (const s of data.customSchemes) {
          this.memSchemeOverrides.set(s.id, s);
        }
      }

      // Apply persisted scheme overrides/deletions onto freshly loaded bundled catalog
      const merged = new Map<string, SchemeDefinition>();
      for (const s of this.cachedSchemes) {
        if (!this.memDeletedIds.has(s.id)) merged.set(s.id, s);
      }
      for (const [id, s] of this.memSchemeOverrides.entries()) {
        if (!this.memDeletedIds.has(id)) merged.set(id, s);
      }
      this.cachedSchemes = Array.from(merged.values()).sort((a, b) => a.id.localeCompare(b.id));

      if (data.sessions && typeof data.sessions === 'object') {
        for (const [id, sess] of Object.entries(data.sessions)) {
          this.memSessions.set(id, sess);
        }
      }

      if (data.stats) {
        this.memStats.totalSessions = data.stats.totalSessions ?? 0;
        this.memStats.totalTurns = data.stats.totalTurns ?? 0;
        this.memStats.voiceTurns = data.stats.voiceTurns ?? 0;
        this.memStats.textTurns = data.stats.textTurns ?? 0;
        this.memStats.lang = {
          en: data.stats.lang?.en ?? 0,
          te: data.stats.lang?.te ?? 0,
          hi: data.stats.lang?.hi ?? 0,
        };
        this.memStats.outcomes = {
          eligible: data.stats.outcomes?.eligible ?? 0,
          needsMoreInfo: data.stats.outcomes?.needsMoreInfo ?? 0,
          notEligible: data.stats.outcomes?.notEligible ?? 0,
          blocked: data.stats.outcomes?.blocked ?? 0,
        };
        this.memStats.schemes.clear();
        if (data.stats.schemes) {
          for (const [k, v] of Object.entries(data.stats.schemes)) {
            this.memStats.schemes.set(k, v);
          }
        }
        this.memStats.recentActivity = Array.isArray(data.stats.recentActivity)
          ? data.stats.recentActivity.slice(0, 25)
          : [];
      }
    } catch (err) {
      console.warn('[AwsRepository] Failed to hydrate local store file:', err);
    }
  }

  private scheduleLocalPersist(): void {
    if (!this.memoryFallbackMode || !this.config.persistLocalFallback) return;
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.flushLocalStore();
    }, 120);
    this.persistTimer.unref();
  }

  flushLocalStore(): void {
    if (!this.memoryFallbackMode || !this.config.persistLocalFallback) return;
    try {
      const dir = path.dirname(this.config.localStorePath);
      fs.mkdirSync(dir, { recursive: true });
      const payload: PersistedLocalStore = {
        customSchemes: Array.from(this.memSchemeOverrides.values()),
        deletedSchemeIds: Array.from(this.memDeletedIds.values()),
        sessions: Object.fromEntries(this.memSessions.entries()),
        stats: {
          totalSessions: this.memStats.totalSessions,
          totalTurns: this.memStats.totalTurns,
          voiceTurns: this.memStats.voiceTurns,
          textTurns: this.memStats.textTurns,
          lang: { ...this.memStats.lang },
          outcomes: { ...this.memStats.outcomes },
          schemes: Object.fromEntries(this.memStats.schemes.entries()),
          recentActivity: this.memStats.recentActivity,
        },
      };
      const tmpPath = `${this.config.localStorePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf-8');
      fs.renameSync(tmpPath, this.config.localStorePath);
    } catch (err) {
      console.warn('[AwsRepository] Failed to persist local store file:', err);
    }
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
      } catch (err) {
        console.warn('[AwsRepository] S3 field schema read failed; using cached schema:', err);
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
      } catch (err) {
        console.warn('[AwsRepository] DynamoDB scheme scan failed; using cached catalog:', err);
      }
    }
    return this.cachedSchemes;
  }

  async getSchemeById(schemeId: string): Promise<SchemeDefinition | null> {
    const schemes = await this.getAllSchemes();
    return schemes.find((s) => s.id === schemeId) ?? null;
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

    this.memDeletedIds.delete(scheme.id);
    this.memSchemeOverrides.set(scheme.id, scheme);
    const existingIdx = this.cachedSchemes.findIndex((s) => s.id === scheme.id);
    if (existingIdx >= 0) {
      this.cachedSchemes[existingIdx] = scheme;
    } else {
      this.cachedSchemes.push(scheme);
      this.cachedSchemes.sort((a, b) => a.id.localeCompare(b.id));
    }
    this.scheduleLocalPersist();
  }

  async updateSchemeVerification(
    schemeId: string,
    patch: {
      verificationStatus: VerificationStatus;
      verifiedBy?: string;
      reviewNote?: string;
      lastChecked?: string;
    }
  ): Promise<SchemeDefinition | null> {
    const existing = await this.getSchemeById(schemeId);
    if (!existing) return null;

    const nowDate = new Date().toISOString().slice(0, 10);
    const updated: SchemeDefinition = {
      ...existing,
      verificationStatus: patch.verificationStatus,
      verifiedBy:
        patch.verificationStatus === 'verified'
          ? patch.verifiedBy ?? 'Admin Reviewer'
          : patch.verifiedBy ?? existing.verifiedBy,
      verifiedAt:
        patch.verificationStatus === 'verified' ? new Date().toISOString() : undefined,
      reviewNote: patch.reviewNote,
      lastChecked:
        patch.lastChecked ?? (patch.verificationStatus === 'verified' ? nowDate : existing.lastChecked),
    };

    await this.saveScheme(updated);
    return updated;
  }

  async deleteScheme(schemeId: string): Promise<boolean> {
    const existing = await this.getSchemeById(schemeId);
    if (!existing) return false;

    if (!this.memoryFallbackMode) {
      await this.clients.dynamoDoc.send(
        new DeleteCommand({
          TableName: this.config.schemesTable,
          Key: { schemeId },
        })
      );
      try {
        await this.clients.s3.send(
          new DeleteObjectCommand({
            Bucket: this.config.s3Bucket,
            Key: `datasets/custom/${schemeId}.json`,
          })
        );
      } catch (err) {
        console.warn('[AwsRepository] Optional S3 custom scheme cleanup failed:', err);
      }
    }

    this.memSchemeOverrides.delete(schemeId);
    this.memDeletedIds.add(schemeId);
    this.cachedSchemes = this.cachedSchemes.filter((s) => s.id !== schemeId);
    this.scheduleLocalPersist();
    return true;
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
    if (this.memoryFallbackMode) {
      this.scheduleLocalPersist();
      return;
    }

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
    contentType: string,
    options: { includePresignedUrl?: boolean } = {}
  ): Promise<{ s3Key: string; presignedUrl: string }> {
    if (this.memoryFallbackMode) {
      throw new Error('S3 storage inactive in local file fallback mode');
    }

    await this.clients.s3.send(
      new PutObjectCommand({
        Bucket: this.config.s3Bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      })
    );

    if (options.includePresignedUrl === false) {
      return { s3Key: key, presignedUrl: '' };
    }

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

  async deleteAudioAsset(key: string): Promise<void> {
    if (this.memoryFallbackMode) return;
    try {
      await this.clients.s3.send(
        new DeleteObjectCommand({
          Bucket: this.config.s3Bucket,
          Key: key,
        })
      );
    } catch (err) {
      console.warn(`[AwsRepository] Failed to delete temporary audio asset ${key}:`, err);
    }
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
    const blockedCount = params.evaluations.filter((e) => e.status === 'blocked_unverified').length;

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
      this.memStats.outcomes.blocked += blockedCount;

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
      this.scheduleLocalPersist();
      return;
    }

    const langField = `lang_${params.language}`;
    const modField = params.modality === 'voice' ? 'voiceTurns' : 'textTurns';

    // Write global counters atomically
    await this.clients.dynamoDoc.send(
      new UpdateCommand({
        TableName: this.config.analyticsTable,
        Key: { metricKey: 'GLOBAL_STATS' },
        UpdateExpression: `ADD totalSessions :newSess, totalTurns :one, ${modField} :one, ${langField} :one, outcomeEligible :el, outcomeNeedsInfo :ni, outcomeNotEligible :ne, outcomeBlocked :bl`,
        ExpressionAttributeValues: {
          ':newSess': params.isNewSession ? 1 : 0,
          ':one': 1,
          ':el': eligibleCount,
          ':ni': needsInfoCount,
          ':ne': notEligibleCount,
          ':bl': blockedCount,
        },
      })
    );

    // Parallel scheme counter updates + immutable append-only event record (no read-modify-write race)
    const eventKey = `EVENT#${eventEntry.timestamp}#${crypto.randomUUID().slice(0, 8)}`;
    await Promise.all([
      ...toTrack.map((ev) =>
        this.clients.dynamoDoc.send(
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
        )
      ),
      this.clients.dynamoDoc.send(
        new PutCommand({
          TableName: this.config.analyticsTable,
          Item: {
            metricKey: eventKey,
            ...eventEntry,
          },
        })
      ),
    ]);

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
              {
                MetricName: 'BlockedUnverifiedSchemes',
                Value: blockedCount,
                Unit: 'Count',
              },
            ],
          })
        );
      } catch (err) {
        console.warn('[AwsRepository] CloudWatch metric publish failed:', err);
      }
    }
  }

  private computeCatalogHealth(schemes: SchemeDefinition[]) {
    let verifiedSchemes = 0;
    let unverifiedSchemes = 0;
    let needsReviewSchemes = 0;
    for (const s of schemes) {
      const status = s.verificationStatus ?? 'unverified';
      if (status === 'verified') verifiedSchemes += 1;
      else if (status === 'needs_review') needsReviewSchemes += 1;
      else unverifiedSchemes += 1;
    }
    return {
      totalSchemes: schemes.length,
      verifiedSchemes,
      unverifiedSchemes,
      needsReviewSchemes,
    };
  }

  private buildServicesStatus() {
    const storageMode = this.getStorageMode();
    return {
      mode: this.config.awsMode,
      storageMode,
      region: this.config.awsRegion,
      services: {
        dynamodb: {
          configured: storageMode !== 'local-file',
          provider:
            storageMode === 'aws'
              ? 'Amazon DynamoDB'
              : storageMode === 'local-aws-emulators'
                ? `DynamoDB Local (${this.config.dynamodbEndpoint})`
                : this.config.persistLocalFallback
                  ? 'Persistent Local JSON Store (.local-data/store.json)'
                  : 'In-Memory Store',
        },
        s3: {
          configured: storageMode !== 'local-file',
          provider:
            storageMode === 'aws'
              ? 'Amazon S3'
              : storageMode === 'local-aws-emulators'
                ? `S3 Local (${this.config.s3Endpoint})`
                : 'Bundled JSON Datasets (data/schemes/)',
        },
        bedrock: {
          configured: this.config.useBedrock,
          provider: this.config.useBedrock
            ? `Amazon Bedrock (${this.config.bedrockModelId})`
            : 'Local Schema-Driven Multilingual NLU (EN / TE / HI)',
        },
        transcribe: {
          configured: this.config.useTranscribe,
          provider: this.config.useTranscribe
            ? 'Amazon Transcribe (en-IN / te-IN / hi-IN)'
            : `Local Whisper ONNX (${this.config.localAsrEngine})`,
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
            : 'Native Multilingual Dataset Templates (EN / TE / HI)',
        },
      },
    };
  }

  async getAnalyticsSummary(): Promise<AdminAnalyticsSummary> {
    const schemes = await this.getAllSchemes();
    const catalogHealth = this.computeCatalogHealth(schemes);
    const awsStatus = this.buildServicesStatus();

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
        catalogHealth,
        topQueriedSchemes,
        topCategories,
        recentActivity: this.memStats.recentActivity,
        awsStatus,
      };
    }

    const scan = await this.clients.dynamoDoc.send(
      new ScanCommand({
        TableName: this.config.analyticsTable,
      })
    );

    const items = scan.Items ?? [];
    const globalItem = items.find((i) => i.metricKey === 'GLOBAL_STATS') ?? {};
    const schemeItems = items.filter(
      (i) => typeof i.metricKey === 'string' && i.metricKey.startsWith('SCHEME#')
    );

    // Merge append-only EVENT# items with any legacy RECENT_EVENTS list
    const atomicEvents = items
      .filter((i) => typeof i.metricKey === 'string' && i.metricKey.startsWith('EVENT#'))
      .map((i) => ({
        timestamp: String(i.timestamp ?? ''),
        language: (i.language ?? 'en') as SupportedLanguage,
        modality: (i.modality ?? 'text') as 'text' | 'voice',
        eligibleFound: Number(i.eligibleFound ?? 0),
      }));
    const legacyEventsItem = items.find((i) => i.metricKey === 'RECENT_EVENTS');
    const legacyEvents =
      (legacyEventsItem?.events as AdminAnalyticsSummary['recentActivity'] | undefined) ?? [];

    const recentActivity = [...atomicEvents, ...legacyEvents]
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 25);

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
        blocked: Number(globalItem.outcomeBlocked ?? 0),
      },
      catalogHealth,
      topQueriedSchemes,
      topCategories,
      recentActivity,
      awsStatus,
    };
  }
}

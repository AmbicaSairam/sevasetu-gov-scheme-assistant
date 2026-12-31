import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import S3rver from 's3rver';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp, type ServerContainer } from '../../src/app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(__dirname, '../../../..');
const DYNAMO_DIR = path.join(WORKSPACE_ROOT, '.local-tools', 'dynamodb-local');

function waitForPort(port: number, timeoutMs = 20000): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const sock = new net.Socket();
      sock.setTimeout(500);
      sock.once('connect', () => {
        sock.destroy();
        resolve();
      });
      sock.once('error', () => {
        sock.destroy();
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timeout waiting for port ${port}`));
        } else {
          setTimeout(check, 250);
        }
      });
      sock.connect(port, '127.0.0.1');
    };
    check();
  });
}

describe('End-to-End API + DynamoDB Local + S3 Local Integration', () => {
  const dynamoPort = 8190;
  const s3Port = 4690;
  const testBucket = 'gsa-integration-bucket';
  let dynamoProc: ChildProcess | null = null;
  let s3Server: S3rver | null = null;
  let s3TempDir = '';
  let container: ServerContainer;

  beforeAll(async () => {
    s3TempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gsa-s3-int-'));

    dynamoProc = spawn(
      'java',
      [
        `-Djava.library.path=${path.join(DYNAMO_DIR, 'DynamoDBLocal_lib')}`,
        '-jar',
        path.join(DYNAMO_DIR, 'DynamoDBLocal.jar'),
        '-inMemory',
        '-sharedDb',
        '-port',
        String(dynamoPort),
      ],
      { cwd: DYNAMO_DIR, stdio: 'pipe' }
    );
    await waitForPort(dynamoPort);

    s3Server = new S3rver({
      port: s3Port,
      address: '127.0.0.1',
      directory: s3TempDir,
      silent: true,
      configureBuckets: [{ name: testBucket, configs: [] }],
    });
    await s3Server.run();

    container = await buildApp({
      configOverrides: {
        nodeEnv: 'test',
        awsMode: 'local',
        dynamodbEndpoint: `http://127.0.0.1:${dynamoPort}`,
        s3Endpoint: `http://127.0.0.1:${s3Port}`,
        s3Bucket: testBucket,
        schemesTable: 'gsa-int-schemes',
        sessionsTable: 'gsa-int-sessions',
        analyticsTable: 'gsa-int-analytics',
        localTtsEngine: 'none', // Keep integration deterministic offline
      },
    });
    await container.app.ready();
  });

  afterAll(async () => {
    if (container?.app) await container.app.close();
    if (s3Server) await s3Server.close();
    if (dynamoProc && !dynamoProc.killed) dynamoProc.kill('SIGTERM');
    if (s3TempDir) await fs.rm(s3TempDir, { recursive: true, force: true });
  });

  it('seeds verified schemes into DynamoDB Local and S3 Local on startup', async () => {
    const healthRes = await container.app.inject({ method: 'GET', url: '/api/health' });
    expect(healthRes.statusCode).toBe(200);
    const health = healthRes.json();
    expect(health.status).toBe('ok');
    expect(health.catalog.schemesCount).toBeGreaterThanOrEqual(29);

    const apRes = await container.app.inject({
      method: 'GET',
      url: '/api/schemes?jurisdiction=andhra_pradesh',
    });
    expect(apRes.statusCode).toBe(200);
    const apData = apRes.json();
    expect(apData.count).toBeGreaterThanOrEqual(9);

    const tgRes = await container.app.inject({
      method: 'GET',
      url: '/api/schemes?jurisdiction=telangana',
    });
    expect(tgRes.statusCode).toBe(200);
    const tgData = tgRes.json();
    expect(tgData.count).toBeGreaterThanOrEqual(9);

    // Confirm S3 Local bucket genuinely holds field-schema.json
    const { GetObjectCommand } = await import('@aws-sdk/client-s3');
    const s3Obj = await container.clients.s3.send(
      new GetObjectCommand({ Bucket: testBucket, Key: 'datasets/field-schema.json' })
    );
    const schemaJson = JSON.parse(await s3Obj.Body!.transformToString());
    expect(schemaJson.fields.length).toBeGreaterThanOrEqual(20);
  });

  it('executes multi-turn conversation with confirmation, correction, and DynamoDB persistence', async () => {
    // Turn 1: initial query
    const t1 = await container.app.inject({
      method: 'POST',
      url: '/api/chat',
      payload: {
        message: 'I am 65 years old, I live alone in Andhra Pradesh and I have no pension',
        language: 'en',
      },
    });
    expect(t1.statusCode).toBe(200);
    const body1 = t1.json();
    expect(body1.sessionId).toBeTruthy();
    expect(body1.profile.age).toBe(65);
    expect(body1.profile.state).toBe('andhra_pradesh');
    expect(body1.profile.receivesOtherGovtPension).toBe(false);
    expect(body1.followUpQuestion).toBeTruthy();

    // Turn 2: supply BPL + income + 2 acres -> triggers confirmation prompt (no premature result dump or voice)
    const t2 = await container.app.inject({
      method: 'POST',
      url: '/api/chat?audio=true',
      payload: {
        sessionId: body1.sessionId,
        message: 'I have a White Ration Card, rural monthly income Rs 7000, and 2 acres of land',
      },
    });
    expect(t2.statusCode).toBe(200);
    const body2 = t2.json();
    expect(body2.profile.totalLandAcres).toBe(2);
    expect(body2.pendingConfirmations.length).toBeGreaterThan(0);
    expect(body2.pendingConfirmations[0].field).toBe('totalLandAcres');
    expect(body2.pendingConfirmations[0].prompt.en).toContain('2');
    expect(body2.replyText).toBe(body2.pendingConfirmations[0].prompt.en);
    expect(body2.audioBase64).toBeUndefined();

    // Turn 3: user corrects 2 acres to 3 acres
    const t3 = await container.app.inject({
      method: 'POST',
      url: '/api/chat',
      payload: {
        sessionId: body1.sessionId,
        message: 'No, actually 3 acres',
      },
    });
    expect(t3.statusCode).toBe(200);
    const body3 = t3.json();
    expect(body3.profile.totalLandAcres).toBe(3);
    expect(body3.pendingConfirmations.length).toBe(0);

    // Turn 4: verify session retrieved from DynamoDB
    const sessRes = await container.app.inject({
      method: 'GET',
      url: `/api/sessions/${body1.sessionId}`,
    });
    expect(sessRes.statusCode).toBe(200);
    expect(sessRes.json().profile.totalLandAcres).toBe(3);

    // Turn 5: patch remaining fields directly via Profile Inspector endpoint
    const patchRes = await container.app.inject({
      method: 'PATCH',
      url: `/api/sessions/${body1.sessionId}/profile`,
      payload: {
        profile: {
          isGovtEmployeeOrPensionerInFamily: false,
          isIncomeTaxPayer: false,
          ownsFourWheelerPrivate: false,
          monthlyElectricityUnits: 120,
        },
      },
    });
    expect(patchRes.statusCode).toBe(200);
    const patched = patchRes.json();
    const eligibleIds = patched.evaluations
      .filter((e: { status: string }) => e.status === 'eligible')
      .map((e: { schemeId: string }) => e.schemeId);
    expect(eligibleIds).toContain('ap-ntr-bharosa-oap');
    expect(eligibleIds).toContain('nsap-ignoaps');
    expect(eligibleIds).toContain('pm-kisan');
  });

  it('supports adding a brand-new scheme dynamically via DynamoDB + S3 with zero code changes', async () => {
    const newScheme = {
      id: 'ap-nethanna-test',
      name: {
        en: 'AP Handloom Weaver Grant',
        te: 'చేనేత సహాయం',
        hi: 'हथकरघा बुनकर सहायता',
      },
      shortDescription: {
        en: 'Grant for handloom weavers',
        te: 'చేనేత కార్మికులకు గ్రాంట్',
        hi: 'बुनकरों के लिए अनुदान',
      },
      jurisdiction: 'andhra_pradesh',
      category: 'livelihood',
      benefitAmount: { en: 'Rs 25,000 / year', te: 'రూ. 25,000', hi: '25,000 रुपये' },
      benefitSummary: { en: 'Annual grant', te: 'వార్షిక సహాయం', hi: 'वार्षिक सहायता' },
      officialSourceUrl: 'https://ap.gov.in/',
      lastChecked: '2026-12-27',
      department: { en: 'Handlooms Dept', te: 'చేనేత శాఖ', hi: 'हथकरघा विभाग' },
      targetTags: ['weaver', 'handloom'],
      requiredDocuments: [
        { name: { en: 'Weaver ID', te: 'కార్మిక కార్డు', hi: 'बुनकर आईडी' }, mandatory: true },
      ],
      applicationSteps: {
        en: ['Apply at Sachivalayam'],
        te: ['సచివాలయంలో దరఖాస్తు చేయండి'],
        hi: ['सचिवालय में आवेदन करें'],
      },
      officeToVisit: {
        name: { en: 'Grama Sachivalayam', te: 'గ్రామ సచివాలయం', hi: 'ग्राम सचिवालय' },
        portalUrl: 'https://ap.gov.in/',
      },
      eligibilityRule: {
        type: 'all',
        id: 'nethanna_test_root',
        children: [
          {
            type: 'condition',
            id: 'nt_state',
            field: 'state',
            op: 'eq',
            value: 'andhra_pradesh',
            label: { en: 'AP resident', te: 'AP నివాసి', hi: 'AP निवासी' },
            failReason: { en: 'Only AP', te: 'AP మాత్రమే', hi: 'केवल AP' },
            remediation: { en: 'Be AP resident', te: 'AP నివాసి కావాలి', hi: 'AP निवासी बनें' },
          },
          {
            type: 'condition',
            id: 'nt_loom',
            field: 'ownsTraditionalHandloom',
            op: 'eq',
            value: true,
            label: { en: 'Owns loom', te: 'మగ్గం ఉంది', hi: 'करघा है' },
            failReason: { en: 'Needs loom', te: 'మగ్గం కావాలి', hi: 'करघा चाहिए' },
            remediation: { en: 'Own a loom', te: 'మగ్గం ఉండాలి', hi: 'करघा होना चाहिए' },
          },
        ],
      },
    };

    const unauth = await container.app.inject({
      method: 'POST',
      url: '/api/schemes',
      headers: { 'x-admin-passcode': 'wrong-code' },
      payload: newScheme,
    });
    expect(unauth.statusCode).toBe(401);

    const created = await container.app.inject({
      method: 'POST',
      url: '/api/schemes',
      headers: { 'x-admin-passcode': 'batch16-admin-verify' },
      payload: newScheme,
    });
    if (created.statusCode !== 201) {
      throw new Error(`POST /api/schemes failed (${created.statusCode}): ${created.body}`);
    }
    expect(created.statusCode).toBe(201);
    expect(created.json().scheme.verificationStatus).toBe('unverified');

    // Fail-closed safety: newly authored unverified schemes must stay blocked until verified
    const blockedEval = await container.app.inject({
      method: 'POST',
      url: '/api/evaluate',
      payload: {
        profile: {
          state: 'andhra_pradesh',
          ownsTraditionalHandloom: true,
        },
      },
    });
    expect(blockedEval.statusCode).toBe(200);
    const blockedMatch = blockedEval
      .json()
      .evaluations.find((e: { schemeId: string }) => e.schemeId === 'ap-nethanna-test');
    expect(blockedMatch?.status).toBe('blocked_unverified');

    // Admin verifies the scheme rule -> now evaluates deterministically as eligible
    const verifyRes = await container.app.inject({
      method: 'PATCH',
      url: '/api/schemes/ap-nethanna-test/verification',
      headers: { 'x-admin-passcode': 'batch16-admin-verify' },
      payload: { verificationStatus: 'verified', verifiedBy: 'Integration Reviewer' },
    });
    expect(verifyRes.statusCode).toBe(200);

    const evalRes = await container.app.inject({
      method: 'POST',
      url: '/api/evaluate',
      payload: {
        profile: {
          state: 'andhra_pradesh',
          ownsTraditionalHandloom: true,
        },
      },
    });
    expect(evalRes.statusCode).toBe(200);
    const matched = evalRes
      .json()
      .evaluations.find((e: { schemeId: string }) => e.schemeId === 'ap-nethanna-test');
    expect(matched?.status).toBe('eligible');
  });

  it('handles multipart /api/voice/turn gracefully for silent WAV without OOM or crash', async () => {
    const samples = 16000;
    const wav = Buffer.alloc(44 + samples * 2);
    wav.write('RIFF', 0);
    wav.writeUInt32LE(36 + samples * 2, 4);
    wav.write('WAVE', 8);
    wav.write('fmt ', 12);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(16000, 24);
    wav.writeUInt32LE(32000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(samples * 2, 40);

    const boundary = '----GsaVoiceTestBoundary';
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="language"\r\n\r\nen\r\n` +
          `--${boundary}\r\nContent-Disposition: form-data; name="audio"; filename="test.wav"\r\nContent-Type: audio/wav\r\n\r\n`
      ),
      wav,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const voiceRes = await container.app.inject({
      method: 'POST',
      url: '/api/voice/turn',
      headers: {
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: body,
    });

    expect(voiceRes.statusCode).toBe(422);
    const data = voiceRes.json();
    expect(data.transcription?.provider).toBe('silence-rejected');
  });

  it('aggregates live DynamoDB analytics across queried turns', async () => {
    const analyticsRes = await container.app.inject({
      method: 'GET',
      url: '/api/admin/analytics',
    });
    expect(analyticsRes.statusCode).toBe(200);
    const summary = analyticsRes.json();
    expect(summary.totalSessions).toBeGreaterThanOrEqual(1);
    expect(summary.totalTurns).toBeGreaterThanOrEqual(3);
    expect(summary.topQueriedSchemes.length).toBeGreaterThan(0);
    expect(summary.awsStatus.mode).toBe('local');
  });
});

import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const WORKSPACE_ROOT = path.resolve(__dirname, '../../../..');

dotenv.config({ path: path.join(WORKSPACE_ROOT, '.env') });

function resolveDefaultDataDir(): string {
  const candidates = [
    path.join(WORKSPACE_ROOT, 'data'),
    path.resolve(__dirname, '../../data'),
    path.join(process.cwd(), 'data'),
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? candidates[0];
}

export interface AppConfig {
  port: number;
  nodeEnv: string;
  corsOrigin: string;
  awsMode: 'local' | 'aws';
  awsRegion: string;
  awsAccessKeyId: string;
  awsSecretAccessKey: string;
  dynamodbEndpoint?: string;
  s3Endpoint?: string;
  schemesTable: string;
  sessionsTable: string;
  analyticsTable: string;
  s3Bucket: string;
  skipStorageDdl: boolean;
  forceReseedSchemes: boolean;
  useBedrock: boolean;
  bedrockModelId: string;
  useTranscribe: boolean;
  usePolly: boolean;
  pollyVoiceEn: string;
  pollyVoiceHi: string;
  useTranslate: boolean;
  useCloudWatch: boolean;
  localAsrEngine: string;
  localAsrModel?: string;
  localTtsEngine: string;
  adminPasscode: string;
  requireAnalyticsAuth: boolean;
  persistLocalFallback: boolean;
  localStorePath: string;
  dataDir: string;
  serveClient: boolean;
  clientDistDir: string;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const awsMode = (process.env.AWS_MODE === 'aws' ? 'aws' : 'local') as 'local' | 'aws';
  const defaultAwsFlag = awsMode === 'aws';
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const isLambda = Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

  return {
    port: Number(process.env.PORT ?? 4000),
    nodeEnv,
    corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
    awsMode,
    awsRegion: process.env.AWS_REGION ?? 'ap-south-1',
    awsAccessKeyId: process.env.AWS_ACCESS_KEY_ID ?? 'S3RVER',
    awsSecretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? 'S3RVER',
    dynamodbEndpoint:
      awsMode === 'local'
        ? process.env.DYNAMODB_ENDPOINT ?? 'http://127.0.0.1:8000'
        : undefined,
    s3Endpoint:
      awsMode === 'local'
        ? process.env.S3_ENDPOINT ?? 'http://127.0.0.1:4569'
        : undefined,
    schemesTable: process.env.DYNAMODB_SCHEMES_TABLE ?? 'gsa-schemes',
    sessionsTable: process.env.DYNAMODB_SESSIONS_TABLE ?? 'gsa-sessions',
    analyticsTable: process.env.DYNAMODB_ANALYTICS_TABLE ?? 'gsa-analytics',
    s3Bucket: process.env.S3_DATA_BUCKET ?? 'gsa-scheme-assets-local',
    skipStorageDdl:
      process.env.SKIP_STORAGE_DDL !== undefined
        ? process.env.SKIP_STORAGE_DDL === 'true'
        : isLambda,
    forceReseedSchemes: process.env.FORCE_RESEED_SCHEMES === 'true',
    useBedrock:
      process.env.USE_AWS_BEDROCK !== undefined
        ? process.env.USE_AWS_BEDROCK === 'true'
        : defaultAwsFlag,
    bedrockModelId:
      process.env.BEDROCK_MODEL_ID ?? 'anthropic.claude-3-5-sonnet-20241022-v2:0',
    useTranscribe:
      process.env.USE_AWS_TRANSCRIBE !== undefined
        ? process.env.USE_AWS_TRANSCRIBE === 'true'
        : defaultAwsFlag,
    usePolly:
      process.env.USE_AWS_POLLY !== undefined
        ? process.env.USE_AWS_POLLY === 'true'
        : defaultAwsFlag,
    pollyVoiceEn: process.env.POLLY_VOICE_EN ?? 'Kajal',
    pollyVoiceHi: process.env.POLLY_VOICE_HI ?? 'Kajal',
    useTranslate:
      process.env.USE_AWS_TRANSLATE !== undefined
        ? process.env.USE_AWS_TRANSLATE === 'true'
        : defaultAwsFlag,
    useCloudWatch:
      process.env.USE_AWS_CLOUDWATCH !== undefined
        ? process.env.USE_AWS_CLOUDWATCH === 'true'
        : defaultAwsFlag,
    localAsrEngine: process.env.LOCAL_ASR_ENGINE ?? 'local-whisper',
    localAsrModel: process.env.LOCAL_ASR_MODEL || undefined,
    localTtsEngine: process.env.LOCAL_TTS_ENGINE ?? 'neural-edge',
    adminPasscode: process.env.ADMIN_PASSCODE ?? 'batch16-admin-verify',
    requireAnalyticsAuth: process.env.ADMIN_ANALYTICS_REQUIRE_AUTH === 'true',
    persistLocalFallback:
      process.env.PERSIST_LOCAL_FALLBACK !== undefined
        ? process.env.PERSIST_LOCAL_FALLBACK === 'true'
        : nodeEnv !== 'test' && !isLambda,
    localStorePath:
      process.env.LOCAL_STORE_PATH ?? path.join(WORKSPACE_ROOT, '.local-data', 'store.json'),
    dataDir: resolveDefaultDataDir(),
    serveClient:
      process.env.SERVE_CLIENT !== undefined
        ? process.env.SERVE_CLIENT === 'true'
        : nodeEnv === 'production',
    clientDistDir: path.join(WORKSPACE_ROOT, 'apps', 'client', 'dist'),
    ...overrides,
  };
}

import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { CloudWatchClient } from '@aws-sdk/client-cloudwatch';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { PollyClient } from '@aws-sdk/client-polly';
import { S3Client } from '@aws-sdk/client-s3';
import { TranscribeClient } from '@aws-sdk/client-transcribe';
import { TranscribeStreamingClient } from '@aws-sdk/client-transcribe-streaming';
import { TranslateClient } from '@aws-sdk/client-translate';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { AppConfig } from './env.js';

export interface AwsClientRegistry {
  dynamoRaw: DynamoDBClient;
  dynamoDoc: DynamoDBDocumentClient;
  s3: S3Client;
  bedrock: BedrockRuntimeClient;
  transcribe: TranscribeClient;
  transcribeStreaming: TranscribeStreamingClient;
  polly: PollyClient;
  translate: TranslateClient;
  cloudWatch: CloudWatchClient;
}

export function createAwsClients(config: AppConfig): AwsClientRegistry {
  const credentials =
    config.awsMode === 'local'
      ? {
          accessKeyId: config.awsAccessKeyId,
          secretAccessKey: config.awsSecretAccessKey,
        }
      : undefined;

  const dynamoRaw = new DynamoDBClient({
    region: config.awsRegion,
    endpoint: config.dynamodbEndpoint,
    credentials,
  });

  const dynamoDoc = DynamoDBDocumentClient.from(dynamoRaw, {
    marshallOptions: {
      removeUndefinedValues: true,
      convertEmptyValues: false,
    },
  });

  const s3 = new S3Client({
    region: config.awsRegion,
    endpoint: config.s3Endpoint,
    forcePathStyle: config.awsMode === 'local',
    credentials,
  });

  const bedrock = new BedrockRuntimeClient({
    region: config.awsRegion,
    credentials,
  });

  const transcribe = new TranscribeClient({
    region: config.awsRegion,
    credentials,
  });

  const transcribeStreaming = new TranscribeStreamingClient({
    region: config.awsRegion,
    credentials,
  });

  const polly = new PollyClient({
    region: config.awsRegion,
    credentials,
  });

  const translate = new TranslateClient({
    region: config.awsRegion,
    credentials,
  });

  const cloudWatch = new CloudWatchClient({
    region: config.awsRegion,
    credentials,
  });

  return {
    dynamoRaw,
    dynamoDoc,
    s3,
    bedrock,
    transcribe,
    transcribeStreaming,
    polly,
    translate,
    cloudWatch,
  };
}

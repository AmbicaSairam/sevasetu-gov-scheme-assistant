import {
  CreateTableCommand,
  DescribeTableCommand,
  ResourceNotFoundException,
} from '@aws-sdk/client-dynamodb';
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { BatchWriteCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FieldDefinition, SchemeDefinition } from '@gsa/shared';
import type { AwsClientRegistry } from '../config/awsClients.js';
import type { AppConfig } from '../config/env.js';

async function ensureTable(
  clients: AwsClientRegistry,
  tableName: string,
  partitionKey: string
): Promise<void> {
  try {
    await clients.dynamoRaw.send(new DescribeTableCommand({ TableName: tableName }));
  } catch (err) {
    if (
      err instanceof ResourceNotFoundException ||
      (err as { name?: string })?.name === 'ResourceNotFoundException'
    ) {
      await clients.dynamoRaw.send(
        new CreateTableCommand({
          TableName: tableName,
          AttributeDefinitions: [{ AttributeName: partitionKey, AttributeType: 'S' }],
          KeySchema: [{ AttributeName: partitionKey, KeyType: 'HASH' }],
          BillingMode: 'PAY_PER_REQUEST',
        })
      );
    } else {
      throw err;
    }
  }
}

async function ensureBucket(clients: AwsClientRegistry, bucket: string): Promise<void> {
  try {
    await clients.s3.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch {
    await clients.s3.send(new CreateBucketCommand({ Bucket: bucket }));
  }
}

export async function loadLocalDataFiles(dataDir: string): Promise<{
  fields: FieldDefinition[];
  schemes: SchemeDefinition[];
  rawFiles: Array<{ key: string; body: string }>;
}> {
  const fieldSchemaPath = path.join(dataDir, 'field-schema.json');
  const fieldSchemaRaw = await fs.readFile(fieldSchemaPath, 'utf-8');
  const fieldSchemaParsed = JSON.parse(fieldSchemaRaw) as { fields: FieldDefinition[] };

  const schemesDir = path.join(dataDir, 'schemes');
  const schemeFiles = (await fs.readdir(schemesDir)).filter((f) => f.endsWith('.json')).sort();

  const schemes: SchemeDefinition[] = [];
  const rawFiles: Array<{ key: string; body: string }> = [
    { key: 'datasets/field-schema.json', body: fieldSchemaRaw },
  ];

  for (const fileName of schemeFiles) {
    const filePath = path.join(schemesDir, fileName);
    const content = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(content) as { schemes: SchemeDefinition[] };
    schemes.push(...parsed.schemes);
    rawFiles.push({ key: `datasets/schemes/${fileName}`, body: content });
  }

  return {
    fields: fieldSchemaParsed.fields,
    schemes,
    rawFiles,
  };
}

export async function bootstrapAwsStorage(
  config: AppConfig,
  clients: AwsClientRegistry
): Promise<{
  fields: FieldDefinition[];
  schemes: SchemeDefinition[];
  storageReady: boolean;
}> {
  const { fields, schemes, rawFiles } = await loadLocalDataFiles(config.dataDir);

  if (!config.skipStorageDdl) {
    await ensureTable(clients, config.schemesTable, 'schemeId');
    await ensureTable(clients, config.sessionsTable, 'sessionId');
    await ensureTable(clients, config.analyticsTable, 'metricKey');
    await ensureBucket(clients, config.s3Bucket);
  }

  // Sync verified JSON rule files to S3 (skipped in Lambda unless explicitly needed via forceReseedSchemes)
  if (!config.skipStorageDdl || config.forceReseedSchemes) {
    for (const file of rawFiles) {
      await clients.s3.send(
        new PutObjectCommand({
          Bucket: config.s3Bucket,
          Key: file.key,
          Body: file.body,
          ContentType: 'application/json',
        })
      );
    }
  }

  // Preserve admin edits and explicit verification status on existing DynamoDB scheme items unless forceReseedSchemes=true,
  // while migrating legacy items missing verificationStatus cleanly.
  const existingVerification = new Map<string, unknown>();
  if (!config.forceReseedSchemes) {
    const existing = await clients.dynamoDoc.send(
      new ScanCommand({
        TableName: config.schemesTable,
        ProjectionExpression: 'schemeId, verificationStatus',
      })
    );
    for (const item of existing.Items ?? []) {
      if (typeof item.schemeId === 'string') {
        existingVerification.set(item.schemeId, item.verificationStatus);
      }
    }
  }

  const toSeed = config.forceReseedSchemes
    ? schemes
    : schemes.filter((s) => {
        if (!existingVerification.has(s.id)) return true;
        return existingVerification.get(s.id) === undefined && Boolean(s.verificationStatus);
      });

  for (let i = 0; i < toSeed.length; i += 25) {
    const chunk = toSeed.slice(i, i + 25);
    await clients.dynamoDoc.send(
      new BatchWriteCommand({
        RequestItems: {
          [config.schemesTable]: chunk.map((scheme) => ({
            PutRequest: {
              Item: {
                schemeId: scheme.id,
                ...scheme,
                updatedAt: new Date().toISOString(),
              },
            },
          })),
        },
      })
    );
  }

  return { fields, schemes, storageReady: true };
}

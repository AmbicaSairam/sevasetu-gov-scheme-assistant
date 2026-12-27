import { loadConfig } from '../../apps/server/src/config/env.js';
import { createAwsClients } from '../../apps/server/src/config/awsClients.js';
import { bootstrapAwsStorage } from '../../apps/server/src/storage/dynamoBootstrap.js';

const config = loadConfig();
const clients = createAwsClients(config);
const res = await bootstrapAwsStorage(config, clients);
console.log(
  `[Seed Local AWS] Seeded ${res.schemes.length} schemes and ${res.fields.length} schema fields into DynamoDB (${config.schemesTable}) and S3 (${config.s3Bucket}).`
);

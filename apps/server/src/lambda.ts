import awsLambdaFastify from '@fastify/aws-lambda';
import { buildApp } from './app.js';

type LambdaProxy = awsLambdaFastify.PromiseHandler<unknown>;
let cachedProxy: LambdaProxy | null = null;

export async function handler(
  event: unknown,
  context: Parameters<LambdaProxy>[1]
) {
  if (!cachedProxy) {
    const { app } = await buildApp({
      configOverrides: {
        awsMode: 'aws',
        nodeEnv: 'production',
        skipStorageDdl: true,
        persistLocalFallback: false,
      },
    });
    await app.ready();
    cachedProxy = awsLambdaFastify<unknown>(app);
  }
  return cachedProxy(event, context);
}

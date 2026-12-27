import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import { createAwsClients, type AwsClientRegistry } from './config/awsClients.js';
import { loadConfig, type AppConfig } from './config/env.js';
import { NluService } from './nlu/nluService.js';
import { registerApiRoutes } from './routes/apiRoutes.js';
import { ConversationService } from './services/conversationService.js';
import { AsrService } from './speech/asrService.js';
import { TtsService } from './speech/ttsService.js';
import { AwsRepository } from './storage/awsRepository.js';
import { bootstrapAwsStorage, loadLocalDataFiles } from './storage/dynamoBootstrap.js';

export interface ServerContainer {
  app: FastifyInstance;
  config: AppConfig;
  clients: AwsClientRegistry;
  repo: AwsRepository;
  conversation: ConversationService;
}

export async function buildApp(options: {
  configOverrides?: Partial<AppConfig>;
  clientsOverride?: AwsClientRegistry;
  skipBootstrap?: boolean;
} = {}): Promise<ServerContainer> {
  const config = loadConfig(options.configOverrides);
  const clients = options.clientsOverride ?? createAwsClients(config);

  const app = Fastify({
    logger: config.nodeEnv !== 'test',
    bodyLimit: 10 * 1024 * 1024,
  });

  await app.register(cors, {
    origin: config.corsOrigin === '*' ? true : [config.corsOrigin, 'http://127.0.0.1:5173', 'http://localhost:5173'],
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  await app.register(multipart, {
    limits: {
      fileSize: 15 * 1024 * 1024,
    },
  });

  const repo = new AwsRepository(config, clients);

  if (!options.skipBootstrap) {
    try {
      const { fields, schemes } = await bootstrapAwsStorage(config, clients);
      repo.setInitialCatalog(fields, schemes);
      repo.setMemoryFallbackMode(false);
    } catch (err) {
      const { fields, schemes } = await loadLocalDataFiles(config.dataDir);
      repo.setInitialCatalog(fields, schemes);
      repo.setMemoryFallbackMode(true);
      app.log.warn({ err }, 'AWS storage unavailable; running with in-memory catalog and session fallback');
    }
  } else {
    const { fields, schemes } = await loadLocalDataFiles(config.dataDir);
    repo.setInitialCatalog(fields, schemes);
    repo.setMemoryFallbackMode(true);
  }

  const nlu = new NluService(config, clients);
  const asr = new AsrService(config, clients, repo);
  const tts = new TtsService(config, clients, repo);
  const conversation = new ConversationService(repo, nlu, tts);

  await registerApiRoutes(app, {
    config,
    repo,
    conversation,
    asr,
    tts,
  });

  app.addHook('onClose', async () => {
    await asr.dispose();
  });

  // Serve built React SPA in production / Render single-service mode
  if (config.serveClient && fs.existsSync(config.clientDistDir)) {
    await app.register(fastifyStatic, {
      root: config.clientDistDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/')) {
        return reply.status(404).send({ error: 'API route not found' });
      }
      return reply.sendFile('index.html', path.resolve(config.clientDistDir));
    });
  }

  return { app, config, clients, repo, conversation };
}

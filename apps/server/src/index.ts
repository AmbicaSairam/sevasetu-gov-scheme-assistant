import { buildApp } from './app.js';

async function startServer() {
  const { app, config } = await buildApp();
  await app.listen({
    port: config.port,
    host: '0.0.0.0',
  });
  app.log.info(
    `Government Scheme Eligibility Assistant API listening on http://localhost:${config.port} (AWS_MODE=${config.awsMode})`
  );
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

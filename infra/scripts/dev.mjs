import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startLocalAwsServices, waitForPort } from './start-local-aws.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const tsxCli = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const viteCli = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

const awsHandles = await startLocalAwsServices();

const serverProc = spawn(
  process.execPath,
  [tsxCli, 'src/index.ts'],
  {
    cwd: path.join(ROOT, 'apps', 'server'),
    stdio: 'inherit',
    env: { ...process.env, AWS_MODE: process.env.AWS_MODE ?? 'local' },
  }
);

await waitForPort(4000, 30000);

const clientProc = spawn(
  process.execPath,
  [viteCli, '--host', '127.0.0.1', '--port', '5173'],
  {
    cwd: path.join(ROOT, 'apps', 'client'),
    stdio: 'inherit',
  }
);

await waitForPort(5173, 30000);

const cleanup = async () => {
  if (!serverProc.killed) serverProc.kill('SIGTERM');
  if (!clientProc.killed) clientProc.kill('SIGTERM');
  await awsHandles.stop();
  process.exit(0);
};

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import S3rver from 's3rver';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const DYNAMO_DIR = path.join(ROOT, '.local-tools', 'dynamodb-local');
const DYNAMO_DATA = path.join(ROOT, '.local-data', 'dynamodb');
const S3_DATA = path.join(ROOT, '.local-data', 's3');

export function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(800);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

export async function waitForPort(port, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isPortOpen(port)) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for port ${port}`);
}

export async function startLocalAwsServices({ dynamoPort = 8000, s3Port = 4569 } = {}) {
  await fsp.mkdir(DYNAMO_DATA, { recursive: true });
  await fsp.mkdir(S3_DATA, { recursive: true });

  let dynamoProc = null;
  const jarPath = path.join(DYNAMO_DIR, 'DynamoDBLocal.jar');
  const libPath = path.join(DYNAMO_DIR, 'DynamoDBLocal_lib');

  if (await isPortOpen(dynamoPort)) {
    console.log(`[Local AWS] DynamoDB Local already active on http://127.0.0.1:${dynamoPort}`);
  } else if (!fs.existsSync(jarPath)) {
    console.log(
      `[Local AWS] DynamoDBLocal.jar not found at ${jarPath}. Server will use persistent local store (.local-data/store.json).`
    );
  } else {
    try {
      dynamoProc = spawn(
        'java',
        [
          `-Djava.library.path=${libPath}`,
          '-jar',
          jarPath,
          '-sharedDb',
          '-dbPath',
          DYNAMO_DATA,
          '-port',
          String(dynamoPort),
        ],
        { cwd: DYNAMO_DIR, stdio: 'pipe' }
      );
      dynamoProc.on('error', (err) => {
        console.warn(`[Local AWS] Unable to launch Java for DynamoDB Local: ${err.message}`);
        dynamoProc = null;
      });
      dynamoProc.stderr.on('data', (d) => {
        const text = d.toString();
        if (text.toLowerCase().includes('error')) {
          console.error('[DynamoDB Local]', text.trim());
        }
      });
      await waitForPort(dynamoPort, 12000);
      console.log(`[Local AWS] DynamoDB Local running on http://127.0.0.1:${dynamoPort}`);
    } catch (err) {
      console.warn(
        `[Local AWS] DynamoDB Local unavailable (${err.message}). Server will fall back to persistent local JSON store (.local-data/store.json).`
      );
      if (dynamoProc && !dynamoProc.killed) {
        dynamoProc.kill('SIGTERM');
      }
      dynamoProc = null;
    }
  }

  let s3Instance = null;
  if (!(await isPortOpen(s3Port))) {
    try {
      s3Instance = new S3rver({
        port: s3Port,
        address: '127.0.0.1',
        directory: S3_DATA,
        silent: true,
        configureBuckets: [{ name: process.env.S3_DATA_BUCKET ?? 'gsa-scheme-assets-local' }],
      });
      await s3Instance.run();
      console.log(`[Local AWS] S3 Local running on http://127.0.0.1:${s3Port}`);
    } catch (err) {
      console.warn(`[Local AWS] S3 Local unavailable (${err.message}); continuing without S3rver.`);
      s3Instance = null;
    }
  } else {
    console.log(`[Local AWS] S3 Local already active on http://127.0.0.1:${s3Port}`);
  }

  return {
    async stop() {
      if (s3Instance) {
        await s3Instance.close();
      }
      if (dynamoProc && !dynamoProc.killed) {
        dynamoProc.kill('SIGTERM');
      }
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const handles = await startLocalAwsServices();
  const shutdown = async () => {
    await handles.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

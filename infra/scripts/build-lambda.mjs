import { execSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const OUT_DIR = path.join(ROOT, '.lambda-bundle');

async function buildLambdaBundle() {
  console.log('[build-lambda] Building shared + server workspaces...');
  execSync('npm run build --workspace=@gsa/shared && npm run build --workspace=@gsa/server', {
    cwd: ROOT,
    stdio: 'inherit',
  });

  await fs.rm(OUT_DIR, { recursive: true, force: true });
  await fs.mkdir(OUT_DIR, { recursive: true });

  await fs.cp(path.join(ROOT, 'apps/server/dist'), path.join(OUT_DIR, 'dist'), {
    recursive: true,
  });
  await fs.cp(path.join(ROOT, 'data'), path.join(OUT_DIR, 'data'), {
    recursive: true,
  });
  await fs.cp(path.join(ROOT, 'packages/shared'), path.join(OUT_DIR, 'packages/shared'), {
    recursive: true,
  });
  await fs.copyFile(
    path.join(ROOT, 'apps/server/package.json'),
    path.join(OUT_DIR, 'package.json')
  );

  // Rewrite @gsa/shared workspace ref to local bundled copy for clean production install
  const pkgPath = path.join(OUT_DIR, 'package.json');
  const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf-8'));
  pkg.dependencies['@gsa/shared'] = 'file:./packages/shared';
  delete pkg.devDependencies;
  await fs.writeFile(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf-8');

  console.log('[build-lambda] Installing production dependencies into .lambda-bundle...');
  execSync('npm install --omit=dev --no-audit --no-fund', {
    cwd: OUT_DIR,
    stdio: 'inherit',
  });

  console.log(`[build-lambda] Ready at ${OUT_DIR} (handler: dist/lambda.handler)`);
}

buildLambdaBundle().catch((err) => {
  console.error('[build-lambda] Failed:', err);
  process.exit(1);
});

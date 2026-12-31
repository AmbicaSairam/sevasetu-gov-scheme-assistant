import { SchemeDefinitionSchema } from '@gsa/shared';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLocalDataFiles } from '../storage/dynamoBootstrap.js';
import {
  evaluateNluDataset,
  evaluateRuleDataset,
  type NluEvalCase,
  type RuleEvalCase,
} from './metrics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../../../data');

async function main() {
  const { fields, schemes } = await loadLocalDataFiles(DATA_DIR);

  // 1. Validate every scheme definition against strict Zod schema
  const schemaErrors: string[] = [];
  for (const s of schemes) {
    const parsed = SchemeDefinitionSchema.safeParse(s);
    if (!parsed.success) {
      schemaErrors.push(`${s.id}: ${parsed.error.message}`);
    }
  }

  // 2. Evaluate golden NLU dataset
  const nluRaw = await fs.readFile(path.join(DATA_DIR, 'eval', 'nlu-eval-dataset.json'), 'utf-8');
  const nluCases = (JSON.parse(nluRaw) as { cases: NluEvalCase[] }).cases;
  const nluReport = evaluateNluDataset(nluCases, fields, schemes);

  // 3. Evaluate golden Rule Engine dataset
  const ruleRaw = await fs.readFile(path.join(DATA_DIR, 'eval', 'rule-eval-dataset.json'), 'utf-8');
  const ruleCases = (JSON.parse(ruleRaw) as { cases: RuleEvalCase[] }).cases;
  const ruleReport = evaluateRuleDataset(ruleCases, schemes);

  console.log('=== Government Scheme Eligibility Assistant Evaluation Report ===');
  console.log(
    `Catalog Schema Validation: ${schemes.length - schemaErrors.length}/${schemes.length} valid (${schemaErrors.length} errors)`
  );
  if (schemaErrors.length > 0) console.log(schemaErrors.join('\n'));

  console.log('\n[1] NLU Attribute Extraction (Local Schema-Driven Multilingual Parser)');
  console.log(`  Cases: ${nluReport.totalCases}`);
  console.log(`  Language Detection Accuracy: ${(nluReport.languageAccuracy * 100).toFixed(1)}%`);
  console.log(`  Confirmation Loop Accuracy:  ${(nluReport.confirmationAccuracy * 100).toFixed(1)}%`);
  console.log(
    `  Overall Slot P/R/F1:         ${(nluReport.precision * 100).toFixed(1)}% / ${(nluReport.recall * 100).toFixed(1)}% / ${(nluReport.f1 * 100).toFixed(1)}%`
  );
  for (const lang of ['en', 'te', 'hi'] as const) {
    const r = nluReport.byLanguage[lang];
    console.log(
      `  - ${lang.toUpperCase()} (${r.cases} cases): P=${(r.precision * 100).toFixed(1)}% R=${(r.recall * 100).toFixed(1)}% F1=${(r.f1 * 100).toFixed(1)}% (TP=${r.tp} FP=${r.fp} FN=${r.fn})`
    );
  }
  if (nluReport.mismatches.length > 0) {
    console.log('  Mismatches:');
    for (const m of nluReport.mismatches) {
      console.log(`    * [${m.id}] ${m.issue}`);
    }
  }

  console.log('\n[2] Deterministic Eligibility Rule Engine Agreement');
  console.log(`  Cases: ${ruleReport.totalCases}`);
  console.log(
    `  Assertions Passed: ${ruleReport.passedAssertions}/${ruleReport.totalAssertions} (${(ruleReport.agreementRate * 100).toFixed(1)}%)`
  );
  if (ruleReport.mismatches.length > 0) {
    console.log('  Mismatches:');
    for (const m of ruleReport.mismatches) {
      console.log(`    * [${m.id}] ${m.schemeId}: expected=${m.expected} actual=${m.actual}`);
    }
  }

  console.log('\n[3] Speech Recognition (WER / CER)');
  console.log(
    '  Harness ready (computeWer / computeCer in apps/server/src/eval/metrics.ts). Status: NOT RUN — requires a recorded EN/TE/HI human audio corpus (no synthetic claims reported).'
  );

  if (schemaErrors.length > 0 || ruleReport.mismatches.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Evaluation failed:', err);
  process.exit(1);
});

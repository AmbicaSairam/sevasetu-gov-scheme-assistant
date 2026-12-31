import type {
  CitizenProfile,
  EligibilityStatus,
  FieldDefinition,
  PendingConfirmation,
  PrimitiveFieldValue,
  SchemeDefinition,
  SupportedLanguage,
} from '@gsa/shared';
import { evaluateAllSchemes } from '../engine/ruleEvaluator.js';
import { parseUtteranceLocally } from '../nlu/multilingualParser.js';

export interface NluEvalCase {
  id: string;
  language: SupportedLanguage;
  text: string;
  pendingConfirmations?: PendingConfirmation[];
  expectedConfirmation?: {
    field: string;
    accepted: boolean;
    correctedValue?: PrimitiveFieldValue;
  };
  expected: Record<string, PrimitiveFieldValue>;
}

export interface RuleEvalCase {
  id: string;
  profile: CitizenProfile;
  assertions: Record<string, EligibilityStatus>;
}

export interface SlotEvalSummary {
  totalCases: number;
  languageAccuracy: number;
  precision: number;
  recall: number;
  f1: number;
  confirmationAccuracy: number;
  byLanguage: Record<
    SupportedLanguage,
    { cases: number; tp: number; fp: number; fn: number; precision: number; recall: number; f1: number }
  >;
  mismatches: Array<{ id: string; issue: string }>;
}

export interface RuleEvalSummary {
  totalCases: number;
  totalAssertions: number;
  passedAssertions: number;
  agreementRate: number;
  mismatches: Array<{ id: string; schemeId: string; expected: EligibilityStatus; actual?: EligibilityStatus }>;
}

function valuesMatch(a: PrimitiveFieldValue | undefined, b: PrimitiveFieldValue): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) <= 0.01;
  }
  return a === b;
}

function prf(tp: number, fp: number, fn: number) {
  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return {
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1: Number(f1.toFixed(4)),
  };
}

export function evaluateNluDataset(
  cases: NluEvalCase[],
  fields: FieldDefinition[],
  schemes: SchemeDefinition[]
): SlotEvalSummary {
  let langHits = 0;
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let confTotal = 0;
  let confHits = 0;
  const mismatches: Array<{ id: string; issue: string }> = [];

  const byLangRaw: Record<SupportedLanguage, { cases: number; tp: number; fp: number; fn: number }> = {
    en: { cases: 0, tp: 0, fp: 0, fn: 0 },
    te: { cases: 0, tp: 0, fp: 0, fn: 0 },
    hi: { cases: 0, tp: 0, fp: 0, fn: 0 },
  };

  for (const c of cases) {
    byLangRaw[c.language].cases += 1;
    const parsed = parseUtteranceLocally({
      text: c.text,
      fieldDefinitions: fields,
      schemes,
      pendingConfirmations: c.pendingConfirmations,
    });

    if (parsed.detectedLanguage === c.language) {
      langHits += 1;
    } else {
      mismatches.push({
        id: c.id,
        issue: `language expected=${c.language} actual=${parsed.detectedLanguage}`,
      });
    }

    if (c.expectedConfirmation) {
      confTotal += 1;
      const got = parsed.confirmationResponse;
      const match =
        got?.field === c.expectedConfirmation.field &&
        got?.accepted === c.expectedConfirmation.accepted &&
        (c.expectedConfirmation.correctedValue === undefined ||
          valuesMatch(got?.correctedValue, c.expectedConfirmation.correctedValue));
      if (match) confHits += 1;
      else {
        mismatches.push({
          id: c.id,
          issue: `confirmation expected=${JSON.stringify(c.expectedConfirmation)} actual=${JSON.stringify(got)}`,
        });
      }
    }

    const actualMap = new Map(parsed.updates.map((u) => [u.field, u.value]));
    for (const [key, expVal] of Object.entries(c.expected)) {
      if (actualMap.has(key) && valuesMatch(actualMap.get(key), expVal)) {
        tp += 1;
        byLangRaw[c.language].tp += 1;
      } else {
        fn += 1;
        byLangRaw[c.language].fn += 1;
        mismatches.push({
          id: c.id,
          issue: `field ${key} expected=${String(expVal)} actual=${String(actualMap.get(key))}`,
        });
      }
    }
    for (const [key, actVal] of actualMap.entries()) {
      if (!(key in c.expected)) {
        // Ignore helper boolean ownsAgriculturalLand automatically emitted alongside totalLandAcres
        if (key === 'ownsAgriculturalLand' && 'totalLandAcres' in c.expected) continue;
        // Ignore gender=female automatically implied alongside widow
        if (key === 'gender' && c.expected.maritalStatus === 'widow' && actVal === 'female') continue;
        fp += 1;
        byLangRaw[c.language].fp += 1;
        mismatches.push({
          id: c.id,
          issue: `unexpected extra field ${key}=${String(actVal)}`,
        });
      }
    }
  }

  const overall = prf(tp, fp, fn);
  const byLanguage = (['en', 'te', 'hi'] as const).reduce(
    (acc, lang) => {
      const r = byLangRaw[lang];
      acc[lang] = { ...r, ...prf(r.tp, r.fp, r.fn) };
      return acc;
    },
    {} as SlotEvalSummary['byLanguage']
  );

  return {
    totalCases: cases.length,
    languageAccuracy: cases.length === 0 ? 1 : Number((langHits / cases.length).toFixed(4)),
    ...overall,
    confirmationAccuracy: confTotal === 0 ? 1 : Number((confHits / confTotal).toFixed(4)),
    byLanguage,
    mismatches,
  };
}

export function evaluateRuleDataset(
  cases: RuleEvalCase[],
  schemes: SchemeDefinition[]
): RuleEvalSummary {
  let totalAssertions = 0;
  let passedAssertions = 0;
  const mismatches: RuleEvalSummary['mismatches'] = [];

  for (const c of cases) {
    const evals = evaluateAllSchemes(schemes, c.profile);
    const byId = new Map(evals.map((e) => [e.schemeId, e.status]));

    for (const [schemeId, expected] of Object.entries(c.assertions)) {
      totalAssertions += 1;
      const actual = byId.get(schemeId);
      if (actual === expected) {
        passedAssertions += 1;
      } else {
        mismatches.push({ id: c.id, schemeId, expected, actual });
      }
    }
  }

  return {
    totalCases: cases.length,
    totalAssertions,
    passedAssertions,
    agreementRate:
      totalAssertions === 0 ? 1 : Number((passedAssertions / totalAssertions).toFixed(4)),
    mismatches,
  };
}

function levenshtein(a: string[], b: string[]): number {
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

export function computeWer(reference: string, hypothesis: string): number {
  const refTokens = reference.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hypTokens = hypothesis.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (refTokens.length === 0) return hypTokens.length === 0 ? 0 : 1;
  return Number((levenshtein(refTokens, hypTokens) / refTokens.length).toFixed(4));
}

export function computeCer(reference: string, hypothesis: string): number {
  const refChars = [...reference.trim().toLowerCase()];
  const hypChars = [...hypothesis.trim().toLowerCase()];
  if (refChars.length === 0) return hypChars.length === 0 ? 0 : 1;
  return Number((levenshtein(refChars, hypChars) / refChars.length).toFixed(4));
}

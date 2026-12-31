import type {
  CitizenProfile,
  EligibilityStatus,
  LocalizedText,
  PrimitiveFieldValue,
  RuleEvaluationTrace,
  RuleNode,
  SchemeDefinition,
  SchemeEvaluationResult,
} from '@gsa/shared';
import { normalizeProfile } from './profileNormalizer.js';

interface NodeEvalOutcome {
  status: 'passed' | 'failed' | 'missing_data';
  passedRules: RuleEvaluationTrace[];
  failedRules: RuleEvaluationTrace[];
  missingFields: Set<string>;
}

function interpolateText(text: LocalizedText, actualValue: PrimitiveFieldValue | undefined): LocalizedText {
  const display = actualValue === undefined ? '' : String(actualValue);
  return {
    en: text.en.replaceAll('{actualValue}', display),
    te: text.te.replaceAll('{actualValue}', display),
    hi: text.hi.replaceAll('{actualValue}', display),
  };
}

function evaluateComparison(
  actual: PrimitiveFieldValue,
  op: string,
  expected: PrimitiveFieldValue | PrimitiveFieldValue[] | [number, number] | undefined
): boolean {
  switch (op) {
    case 'eq':
      return actual === expected;
    case 'neq':
      return actual !== expected;
    case 'gt':
      return typeof actual === 'number' && typeof expected === 'number' && actual > expected;
    case 'gte':
      return typeof actual === 'number' && typeof expected === 'number' && actual >= expected;
    case 'lt':
      return typeof actual === 'number' && typeof expected === 'number' && actual < expected;
    case 'lte':
      return typeof actual === 'number' && typeof expected === 'number' && actual <= expected;
    case 'in':
      return Array.isArray(expected) && (expected as PrimitiveFieldValue[]).includes(actual);
    case 'not_in':
      return Array.isArray(expected) && !(expected as PrimitiveFieldValue[]).includes(actual);
    case 'between':
      return (
        typeof actual === 'number' &&
        Array.isArray(expected) &&
        expected.length === 2 &&
        typeof expected[0] === 'number' &&
        typeof expected[1] === 'number' &&
        actual >= expected[0] &&
        actual <= expected[1]
      );
    case 'exists':
      return actual !== undefined && actual !== null && actual !== '';
    default:
      return false;
  }
}

export function evaluateRuleNode(node: RuleNode, profile: CitizenProfile): NodeEvalOutcome {
  if (node.type === 'condition') {
    const actual = profile[node.field];
    if (node.op === 'exists') {
      const hasVal = actual !== undefined && actual !== null && actual !== '';
      if (hasVal) {
        return {
          status: 'passed',
          passedRules: [
            {
              ruleId: node.id,
              label: node.label,
              status: 'passed',
              missingFields: [],
              actualValue: actual,
            },
          ],
          failedRules: [],
          missingFields: new Set(),
        };
      }
      return {
        status: 'failed',
        passedRules: [],
        failedRules: [
          {
            ruleId: node.id,
            label: node.label,
            status: 'failed',
            missingFields: [],
            failReason: interpolateText(node.failReason, undefined),
            remediation: node.remediation,
          },
        ],
        missingFields: new Set(),
      };
    }

    if (actual === undefined || actual === null) {
      return {
        status: 'missing_data',
        passedRules: [],
        failedRules: [],
        missingFields: new Set([node.field]),
      };
    }

    const ok = evaluateComparison(actual, node.op, node.value);
    if (ok) {
      return {
        status: 'passed',
        passedRules: [
          {
            ruleId: node.id,
            label: node.label,
            status: 'passed',
            missingFields: [],
            actualValue: actual,
          },
        ],
        failedRules: [],
        missingFields: new Set(),
      };
    }

    return {
      status: 'failed',
      passedRules: [],
      failedRules: [
        {
          ruleId: node.id,
          label: node.label,
          status: 'failed',
          missingFields: [],
          actualValue: actual,
          failReason: interpolateText(node.failReason, actual),
          remediation: node.remediation,
        },
      ],
      missingFields: new Set(),
    };
  }

  if (node.type === 'weighted_sum_lt') {
    const missing = new Set<string>();
    let sum = 0;
    for (const term of node.terms) {
      const val = profile[term.field];
      if (typeof val !== 'number') {
        missing.add(term.field);
      } else {
        sum += val * term.weight;
      }
    }
    if (missing.size > 0) {
      return { status: 'missing_data', passedRules: [], failedRules: [], missingFields: missing };
    }
    if (sum < node.threshold) {
      return {
        status: 'passed',
        passedRules: [{ ruleId: node.id, label: node.label, status: 'passed', missingFields: [], actualValue: sum }],
        failedRules: [],
        missingFields: new Set(),
      };
    }
    return {
      status: 'failed',
      passedRules: [],
      failedRules: [
        {
          ruleId: node.id,
          label: node.label,
          status: 'failed',
          missingFields: [],
          actualValue: Number(sum.toFixed(2)),
          failReason: interpolateText(node.failReason, Number(sum.toFixed(2))),
          remediation: node.remediation,
        },
      ],
      missingFields: new Set(),
    };
  }

  if (node.type === 'not') {
    const inner = evaluateRuleNode(node.child, profile);
    if (inner.status === 'missing_data') return inner;
    if (inner.status === 'failed') {
      return {
        status: 'passed',
        passedRules: node.label
          ? [{ ruleId: node.id, label: node.label, status: 'passed', missingFields: [] }]
          : [],
        failedRules: [],
        missingFields: new Set(),
      };
    }
    return {
      status: 'failed',
      passedRules: [],
      failedRules: node.failReason && node.label
        ? [
            {
              ruleId: node.id,
              label: node.label,
              status: 'failed',
              missingFields: [],
              failReason: node.failReason,
              remediation: node.remediation,
            },
          ]
        : inner.passedRules,
      missingFields: new Set(),
    };
  }

  if (node.type === 'all') {
    const passedRules: RuleEvaluationTrace[] = [];
    const failedRules: RuleEvaluationTrace[] = [];
    const missingFields = new Set<string>();

    for (const child of node.children) {
      const res = evaluateRuleNode(child, profile);
      passedRules.push(...res.passedRules);
      failedRules.push(...res.failedRules);
      res.missingFields.forEach((f) => missingFields.add(f));
    }

    if (failedRules.length > 0) {
      return { status: 'failed', passedRules, failedRules, missingFields };
    }
    if (missingFields.size > 0) {
      return { status: 'missing_data', passedRules, failedRules, missingFields };
    }
    return { status: 'passed', passedRules, failedRules, missingFields };
  }

  if (node.type === 'any') {
    const missingFields = new Set<string>();
    const childOutcomes = node.children.map((child) => evaluateRuleNode(child, profile));

    const firstPassed = childOutcomes.find((o) => o.status === 'passed');
    if (firstPassed) {
      return {
        status: 'passed',
        passedRules:
          firstPassed.passedRules.length > 0
            ? firstPassed.passedRules
            : node.label
              ? [{ ruleId: node.id, label: node.label, status: 'passed', missingFields: [] }]
              : [],
        failedRules: [],
        missingFields: new Set(),
      };
    }

    childOutcomes.forEach((o) => o.missingFields.forEach((f) => missingFields.add(f)));
    if (missingFields.size > 0) {
      return { status: 'missing_data', passedRules: [], failedRules: [], missingFields };
    }

    if (node.label && node.failReason) {
      return {
        status: 'failed',
        passedRules: [],
        failedRules: [
          {
            ruleId: node.id,
            label: node.label,
            status: 'failed',
            missingFields: [],
            failReason: node.failReason,
            remediation: node.remediation,
          },
        ],
        missingFields: new Set(),
      };
    }

    return {
      status: 'failed',
      passedRules: [],
      failedRules: childOutcomes.flatMap((o) => o.failedRules),
      missingFields: new Set(),
    };
  }

  // node.type === 'when'
  const condResult = evaluateRuleNode(node.condition, profile);
  if (condResult.status === 'passed') {
    return evaluateRuleNode(node.then, profile);
  }
  if (condResult.status === 'failed') {
    if (node.else) return evaluateRuleNode(node.else, profile);
    return { status: 'passed', passedRules: [], failedRules: [], missingFields: new Set() };
  }

  // Branch convergence optimization when condition field is missing:
  // If both then and else yield the exact same pass/fail outcome, resolve without asking condition field.
  const thenRes = evaluateRuleNode(node.then, profile);
  const elseRes = node.else
    ? evaluateRuleNode(node.else, profile)
    : { status: 'passed' as const, passedRules: [], failedRules: [], missingFields: new Set<string>() };

  if (thenRes.status === 'passed' && elseRes.status === 'passed') {
    return thenRes;
  }
  if (thenRes.status === 'failed' && elseRes.status === 'failed') {
    const thenIds = thenRes.failedRules.map((r) => r.ruleId).sort().join('|');
    const elseIds = elseRes.failedRules.map((r) => r.ruleId).sort().join('|');
    if (thenIds === elseIds) {
      return thenRes;
    }
    // Branches failed differently while condition field is missing: surface both without misattributing a branch
    const seen = new Set<string>();
    const combinedFailed = [...thenRes.failedRules, ...elseRes.failedRules].filter((r) => {
      if (seen.has(r.ruleId)) return false;
      seen.add(r.ruleId);
      return true;
    });
    return {
      status: 'failed',
      passedRules: [],
      failedRules: combinedFailed,
      missingFields: new Set(),
    };
  }

  const combinedMissing = new Set<string>(condResult.missingFields);
  thenRes.missingFields.forEach((f) => combinedMissing.add(f));
  elseRes.missingFields.forEach((f) => combinedMissing.add(f));
  return {
    status: 'missing_data',
    passedRules: [],
    failedRules: [],
    missingFields: combinedMissing,
  };
}

export function evaluateScheme(
  scheme: SchemeDefinition,
  rawProfile: CitizenProfile
): SchemeEvaluationResult {
  const verificationStatus = scheme.verificationStatus ?? 'unverified';

  // Fail-closed rule verification gate: unverified or needs_review schemes are blocked from eligibility verdicts
  if (verificationStatus !== 'verified') {
    const blockedReason: LocalizedText =
      verificationStatus === 'needs_review'
        ? {
            en: 'This scheme rule is flagged for re-verification against official guidelines. Assessment is temporarily paused to prevent inaccurate advice.',
            te: 'ఈ పథకం నియమాలు అధికారిక మార్గదర్శకాలతో మళ్ళీ ధృవీకరించబడుతున్నాయి. తప్పుడు సమాచారం నివారించేందుకు అర్హత తనిఖీ తాత్కాలికంగా నిలిపివేయబడింది.',
            hi: 'इस योजना के नियम आधिकारिक दिशानिर्देशों के साथ पुनः सत्यापन हेतु चिह्नित हैं। गलत जानकारी रोकने के लिए पात्रता जांच अस्थायी रूप से रोकी गई है।',
          }
        : {
            en: 'This scheme rule has not yet been verified against an official government notification. Eligibility assessment is blocked until an administrator verifies it.',
            te: 'ఈ పథకం నియమాలు ఇంకా అధికారిక ప్రభుత్వ ప్రకటనతో ధృవీకరించబడలేదు. నిర్వాహకుడు ధృవీకరించే వరకు అర్హత తనిఖీ నిలిపివేయబడింది.',
            hi: 'इस योजना के नियम अभी तक आधिकारिक सरकारी अधिसूचना से सत्यापित नहीं हुए हैं। व्यवस्थापक द्वारा सत्यापन होने तक पात्रता जांच अवरुद्ध है।',
          };

    return {
      schemeId: scheme.id,
      schemeName: scheme.name,
      jurisdiction: scheme.jurisdiction,
      category: scheme.category,
      status: 'blocked_unverified',
      matchScore: 0,
      benefitAmount: scheme.benefitAmount,
      benefitSummary: scheme.benefitSummary,
      officialSourceUrl: scheme.officialSourceUrl,
      lastChecked: scheme.lastChecked,
      verificationStatus,
      verifiedBy: scheme.verifiedBy,
      verifiedAt: scheme.verifiedAt,
      blockedReason,
      department: scheme.department,
      passedRules: [],
      failedRules: [],
      missingFields: [],
      requiredDocuments: scheme.requiredDocuments,
      applicationSteps: scheme.applicationSteps,
      officeToVisit: scheme.officeToVisit,
    };
  }

  const profile = normalizeProfile(rawProfile);
  const outcome = evaluateRuleNode(scheme.eligibilityRule, profile);

  let status: EligibilityStatus;
  if (outcome.status === 'passed') {
    status = 'eligible';
  } else if (outcome.status === 'failed') {
    status = 'not_eligible';
  } else {
    status = 'needs_more_info';
  }

  const totalEvaluated = outcome.passedRules.length + outcome.failedRules.length;
  const totalSignals = totalEvaluated + outcome.missingFields.size;
  const matchScore =
    status === 'eligible'
      ? 1
      : totalSignals === 0
        ? 0
        : Number((outcome.passedRules.length / Math.max(1, totalSignals)).toFixed(2));

  const missingOrdered = orderMissingFields(
    Array.from(outcome.missingFields),
    scheme.priorityQuestionOrder
  );

  return {
    schemeId: scheme.id,
    schemeName: scheme.name,
    jurisdiction: scheme.jurisdiction,
    category: scheme.category,
    status,
    matchScore,
    benefitAmount: scheme.benefitAmount,
    benefitSummary: scheme.benefitSummary,
    officialSourceUrl: scheme.officialSourceUrl,
    lastChecked: scheme.lastChecked,
    verificationStatus,
    verifiedBy: scheme.verifiedBy,
    verifiedAt: scheme.verifiedAt,
    department: scheme.department,
    passedRules: outcome.passedRules,
    failedRules: outcome.failedRules,
    missingFields: status === 'not_eligible' ? [] : missingOrdered,
    requiredDocuments: scheme.requiredDocuments,
    applicationSteps: scheme.applicationSteps,
    officeToVisit: scheme.officeToVisit,
  };
}

function orderMissingFields(missing: string[], priorityOrder?: string[]): string[] {
  if (!priorityOrder || priorityOrder.length === 0) return missing;
  const indexMap = new Map(priorityOrder.map((k, idx) => [k, idx]));
  return [...missing].sort((a, b) => {
    const idxA = indexMap.get(a) ?? 999;
    const idxB = indexMap.get(b) ?? 999;
    return idxA - idxB;
  });
}

export function evaluateAllSchemes(
  schemes: SchemeDefinition[],
  rawProfile: CitizenProfile
): SchemeEvaluationResult[] {
  const results = schemes.map((scheme) => evaluateScheme(scheme, rawProfile));

  const statusRank: Record<EligibilityStatus, number> = {
    eligible: 0,
    needs_more_info: 1,
    not_eligible: 2,
    blocked_unverified: 3,
  };

  return results.sort((a, b) => {
    const rankDiff = statusRank[a.status] - statusRank[b.status];
    if (rankDiff !== 0) return rankDiff;
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    if (a.missingFields.length !== b.missingFields.length) {
      return a.missingFields.length - b.missingFields.length;
    }
    return a.schemeId.localeCompare(b.schemeId);
  });
}

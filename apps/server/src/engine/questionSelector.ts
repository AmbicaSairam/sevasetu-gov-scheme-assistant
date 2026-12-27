import type {
  CitizenProfile,
  FieldDefinition,
  SchemeEvaluationResult,
  SupportedLanguage,
} from '@gsa/shared';

export interface SelectedFollowUp {
  field: string;
  prompt: string;
  options?: Array<{ value: string; label: string }>;
}

/**
 * Selects the highest-impact single missing field across candidate schemes that need more info,
 * prioritizing focused categories/schemes and fields that unlock the most schemes at once.
 */
export function selectNextFollowUpQuestion(
  evaluations: SchemeEvaluationResult[],
  profile: CitizenProfile,
  fieldDefinitions: FieldDefinition[],
  language: SupportedLanguage,
  focusedCategories: string[] = [],
  focusedSchemeIds: string[] = []
): SelectedFollowUp | null {
  const candidates = evaluations.filter((e) => e.status === 'needs_more_info' && e.missingFields.length > 0);
  if (candidates.length === 0) return null;

  // Prefer focused schemes/categories if user expressed a specific need
  const focusedPool = candidates.filter(
    (e) =>
      focusedSchemeIds.includes(e.schemeId) ||
      focusedCategories.includes(e.category)
  );
  const pool = focusedPool.length > 0 ? focusedPool : candidates;

  // Score each missing field: higher score if it appears first in priority list of near-ready schemes
  const fieldScore = new Map<string, number>();

  for (const schemeEval of pool) {
    const proximityWeight = 1 / Math.max(1, schemeEval.missingFields.length) + schemeEval.matchScore;
    schemeEval.missingFields.forEach((fieldKey, idx) => {
      if (profile[fieldKey] !== undefined) return;
      // Give extra boost to the first priority missing field for each scheme
      const positionBonus = idx === 0 ? 3.0 : 1.0 / (idx + 1);
      // Foundational fields (state, age, BPL, income) unlock many schemes rapidly
      const foundationBonus =
        fieldKey === 'state'
          ? 2.2
          : fieldKey === 'isBplOrWhiteRationCard'
            ? 1.6
            : fieldKey === 'age'
              ? 1.5
              : 1.0;
      const current = fieldScore.get(fieldKey) ?? 0;
      fieldScore.set(fieldKey, current + proximityWeight * positionBonus * foundationBonus);
    });
  }

  let bestField: string | null = null;
  let bestScore = -1;
  for (const [key, score] of fieldScore.entries()) {
    if (score > bestScore) {
      bestScore = score;
      bestField = key;
    }
  }

  if (!bestField) return null;
  const def = fieldDefinitions.find((f) => f.key === bestField);
  if (!def) return null;

  const options =
    def.type === 'boolean'
      ? [
          { value: 'true', label: language === 'te' ? 'అవును' : language === 'hi' ? 'हाँ' : 'Yes' },
          { value: 'false', label: language === 'te' ? 'కాదు' : language === 'hi' ? 'नहीं' : 'No' },
        ]
      : def.options?.map((o) => ({ value: o.value, label: o.label[language] }));

  return {
    field: def.key,
    prompt: def.questionPrompt[language],
    options,
  };
}

import type { CitizenProfile, FieldDefinition } from '@gsa/shared';

/**
 * Normalizes cross-unit profile attributes without mutating original caller objects.
 * Keeps monthly/annual income and wet/dry/total land synchronized across schemes.
 */
export function normalizeProfile(raw: CitizenProfile): CitizenProfile {
  const profile: CitizenProfile = { ...raw };

  if (
    typeof profile.monthlyHouseholdIncome === 'number' &&
    profile.annualHouseholdIncome === undefined
  ) {
    profile.annualHouseholdIncome = Math.round(profile.monthlyHouseholdIncome * 12);
  } else if (
    typeof profile.annualHouseholdIncome === 'number' &&
    profile.monthlyHouseholdIncome === undefined
  ) {
    profile.monthlyHouseholdIncome = Math.round(profile.annualHouseholdIncome / 12);
  }

  const hasWet = typeof profile.wetLandAcres === 'number';
  const hasDry = typeof profile.dryLandAcres === 'number';
  if ((hasWet || hasDry) && profile.totalLandAcres === undefined) {
    profile.totalLandAcres = Number(
      (((profile.wetLandAcres as number) || 0) + ((profile.dryLandAcres as number) || 0)).toFixed(2)
    );
  }

  if (typeof profile.totalLandAcres === 'number' && profile.ownsAgriculturalLand === undefined) {
    profile.ownsAgriculturalLand = profile.totalLandAcres > 0;
  } else if (profile.ownsAgriculturalLand === false && profile.totalLandAcres === undefined) {
    profile.totalLandAcres = 0;
  }

  if (profile.occupation === 'govt_employee' && profile.isGovtEmployeeOrPensionerInFamily === undefined) {
    profile.isGovtEmployeeOrPensionerInFamily = true;
  }

  return profile;
}

export function formatDisplayValue(
  field: string,
  value: unknown,
  fieldMap: Map<string, FieldDefinition>,
  language: 'en' | 'te' | 'hi'
): string {
  if (value === undefined || value === null) return '';
  const def = fieldMap.get(field);
  if (typeof value === 'boolean') {
    if (language === 'te') return value ? 'అవును' : 'కాదు';
    if (language === 'hi') return value ? 'हाँ' : 'नहीं';
    return value ? 'Yes' : 'No';
  }
  if (def?.options) {
    const opt = def.options.find((o) => o.value === String(value));
    if (opt) return opt.label[language];
  }
  if (typeof value === 'number') {
    if (field.toLowerCase().includes('income')) {
      return `Rs ${value.toLocaleString('en-IN')}`;
    }
    return String(value);
  }
  return String(value);
}

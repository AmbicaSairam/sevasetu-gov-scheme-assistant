import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { evaluateAllSchemes, evaluateScheme } from '../../src/engine/ruleEvaluator.js';
import { loadLocalDataFiles } from '../../src/storage/dynamoBootstrap.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../../../data');

const EMOJI_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

describe('Deterministic Rule Engine & Verified Scheme Datasets', async () => {
  const { fields, schemes } = await loadLocalDataFiles(DATA_DIR);

  it('loads valid verified Central, AP, and Telangana schemes with zero emojis', () => {
    expect(schemes.length).toBeGreaterThanOrEqual(29);
    expect(fields.length).toBeGreaterThanOrEqual(20);

    const central = schemes.filter((s) => s.jurisdiction === 'central');
    const ap = schemes.filter((s) => s.jurisdiction === 'andhra_pradesh');
    const tg = schemes.filter((s) => s.jurisdiction === 'telangana');
    expect(central.length).toBeGreaterThanOrEqual(10);
    expect(ap.length).toBeGreaterThanOrEqual(9);
    expect(tg.length).toBeGreaterThanOrEqual(9);

    const serialized = JSON.stringify({ fields, schemes });
    expect(EMOJI_REGEX.test(serialized)).toBe(false);

    for (const s of schemes) {
      expect(s.officialSourceUrl).toMatch(/^https:\/\/.+\.(gov|nic)\.in/);
      expect(s.lastChecked).toBe('2026-12-27');
    }
  });

  it('evaluates 65yo AP BPL senior without pension accurately', () => {
    const profile = {
      state: 'andhra_pradesh',
      residenceArea: 'rural',
      age: 65,
      isBplOrWhiteRationCard: true,
      receivesOtherGovtPension: false,
      monthlyHouseholdIncome: 6000,
      totalLandAcres: 1,
      isGovtEmployeeOrPensionerInFamily: false,
      isIncomeTaxPayer: false,
      ownsFourWheelerPrivate: false,
      monthlyElectricityUnits: 120,
      coveredByPublicHealthScheme: false,
    };

    const results = evaluateAllSchemes(schemes, profile);
    const byId = new Map(results.map((r) => [r.schemeId, r]));

    expect(byId.get('ap-ntr-bharosa-oap')?.status).toBe('eligible');
    expect(byId.get('nsap-ignoaps')?.status).toBe('eligible');
    expect(byId.get('ap-ntr-vaidya-seva')?.status).toBe('eligible');
    expect(byId.get('pm-kisan')?.status).toBe('eligible');
    expect(byId.get('ap-annadata-sukhibhava')?.status).toBe('eligible');

    const pmjay = byId.get('ab-pmjay-vay-vandana');
    expect(pmjay?.status).toBe('not_eligible');
    expect(pmjay?.failedRules[0]?.failReason?.en).toContain('70');
    expect(pmjay?.failedRules[0]?.remediation?.en).toContain('70');
  });

  it('immediately grants AB PM-JAY Vay Vandana for 72yo regardless of income', () => {
    const results = evaluateAllSchemes(schemes, {
      age: 72,
      coveredByPublicHealthScheme: false,
    });
    const pmjay = results.find((r) => r.schemeId === 'ab-pmjay-vay-vandana');
    expect(pmjay?.status).toBe('eligible');
  });

  it('distinguishes tenant farmer eligibility between PM-KISAN and Annadata Sukhibhava', () => {
    const results = evaluateAllSchemes(schemes, {
      state: 'andhra_pradesh',
      occupation: 'tenant_farmer',
      ownsAgriculturalLand: false,
      isIncomeTaxPayer: false,
      isGovtEmployeeOrPensionerInFamily: false,
    });

    const pmKisan = results.find((r) => r.schemeId === 'pm-kisan');
    const annadata = results.find((r) => r.schemeId === 'ap-annadata-sukhibhava');

    expect(pmKisan?.status).toBe('not_eligible');
    expect(annadata?.status).toBe('eligible');
  });

  it('handles PMUY 2.0 vs Deepam 2.0 mutually exclusive LPG connection rules', () => {
    const womanNoGas = {
      state: 'andhra_pradesh',
      gender: 'female',
      age: 34,
      isBplOrWhiteRationCard: true,
      hasExistingLpgConnection: false,
    };

    const pmuyNoGas = evaluateScheme(schemes.find((s) => s.id === 'pmuy-2')!, womanNoGas);
    const deepamNoGas = evaluateScheme(schemes.find((s) => s.id === 'ap-deepam-2')!, womanNoGas);

    expect(pmuyNoGas.status).toBe('eligible');
    expect(deepamNoGas.status).toBe('not_eligible');
    expect(deepamNoGas.failedRules[0]?.remediation?.en).toContain('PMUY 2.0');

    const womanWithGas = { ...womanNoGas, hasExistingLpgConnection: true };
    const pmuyWithGas = evaluateScheme(schemes.find((s) => s.id === 'pmuy-2')!, womanWithGas);
    const deepamWithGas = evaluateScheme(schemes.find((s) => s.id === 'ap-deepam-2')!, womanWithGas);

    expect(pmuyWithGas.status).toBe('not_eligible');
    expect(deepamWithGas.status).toBe('eligible');
  });

  it('evaluates branch convergence on urban vs rural monthly income threshold', () => {
    const ntrOap = schemes.find((s) => s.id === 'ap-ntr-bharosa-oap')!;
    const base = {
      state: 'andhra_pradesh',
      age: 64,
      isBplOrWhiteRationCard: true,
      receivesOtherGovtPension: false,
      totalLandAcres: 0,
      isGovtEmployeeOrPensionerInFamily: false,
      isIncomeTaxPayer: false,
      ownsFourWheelerPrivate: false,
      monthlyElectricityUnits: 90,
    };

    // Rs 8000 passes BOTH rural (<=10k) and urban (<=12k), so residenceArea is not needed
    expect(evaluateScheme(ntrOap, { ...base, monthlyHouseholdIncome: 8000 }).status).toBe('eligible');

    // Rs 11000 passes urban but fails rural -> needs_more_info asking for residenceArea
    const borderline = evaluateScheme(ntrOap, { ...base, monthlyHouseholdIncome: 11000 });
    expect(borderline.status).toBe('needs_more_info');
    expect(borderline.missingFields).toContain('residenceArea');

    // Rs 15000 fails BOTH -> immediately not_eligible
    expect(evaluateScheme(ntrOap, { ...base, monthlyHouseholdIncome: 15000 }).status).toBe('not_eligible');
  });

  it('verifies AP engineering student across Jnanabhumi, NSP Post-Matric, and CSSS', () => {
    const studentProfile = {
      state: 'andhra_pradesh',
      occupation: 'student',
      studentCourseLevel: 'ug_degree_prof',
      isRegularCollegeMode: true,
      socialCategory: 'obc',
      annualHouseholdIncome: 180000,
      class12Above80Percentile: true,
      totalLandAcres: 1,
      ownsFourWheelerPrivate: false,
      isGovtEmployeeOrPensionerInFamily: false,
      isIncomeTaxPayer: false,
    };

    const res = evaluateAllSchemes(schemes, studentProfile);
    const eligibleIds = res.filter((r) => r.status === 'eligible').map((r) => r.schemeId);

    expect(eligibleIds).toContain('ap-jnanabhumi-post-matric');
    expect(eligibleIds).toContain('nsp-post-matric');
    expect(eligibleIds).toContain('pm-usp-csss');
  });

  it('evaluates Telangana farmer, 58yo Cheyutha OAP, Gruha Jyothi, Mahalakshmi LPG, and ePASS schemes accurately', () => {
    const tgFarmerHousehold = {
      state: 'telangana',
      residenceArea: 'rural',
      age: 58,
      occupation: 'farmer',
      totalLandAcres: 3,
      isBplOrWhiteRationCard: true,
      receivesOtherGovtPension: false,
      annualHouseholdIncome: 120000,
      hasExistingLpgConnection: true,
      monthlyElectricityUnits: 165,
      hasPuccaHouse: false,
      isGovtEmployeeOrPensionerInFamily: false,
      isIncomeTaxPayer: false,
    };

    const res = evaluateAllSchemes(schemes, tgFarmerHousehold);
    const byId = new Map(res.map((r) => [r.schemeId, r]));

    expect(byId.get('tg-rythu-bharosa')?.status).toBe('eligible');
    expect(byId.get('tg-cheyutha-oap')?.status).toBe('eligible'); // Age 58 qualifies in Telangana (57+)
    expect(byId.get('ap-ntr-bharosa-oap')?.status).toBe('not_eligible');
    expect(byId.get('nsap-ignoaps')?.status).toBe('not_eligible'); // Central requires 60+
    expect(byId.get('tg-mahalakshmi-lpg')?.status).toBe('eligible');
    expect(byId.get('tg-gruha-jyothi')?.status).toBe('eligible');
    expect(byId.get('tg-indiramma-indlu')?.status).toBe('eligible');
    expect(byId.get('tg-rajiv-aarogyasri')?.status).toBe('eligible');
    expect(byId.get('pm-kisan')?.status).toBe('eligible');

    // Verify Gruha Jyothi >200 units fails with clear remediation
    const highPower = evaluateAllSchemes(schemes, {
      ...tgFarmerHousehold,
      monthlyElectricityUnits: 250,
    });
    const gruhaFail = highPower.find((r) => r.schemeId === 'tg-gruha-jyothi');
    expect(gruhaFail?.status).toBe('not_eligible');
    expect(gruhaFail?.failedRules[0]?.failReason?.en).toContain('250');

    // Verify Telangana ePASS rural vs urban BC income ceiling (Rs 1.8L urban passes, rural fails)
    const tgStudentRural = evaluateAllSchemes(schemes, {
      state: 'telangana',
      residenceArea: 'rural',
      occupation: 'student',
      studentCourseLevel: 'ug_degree_prof',
      isRegularCollegeMode: true,
      socialCategory: 'obc',
      annualHouseholdIncome: 180000,
    });
    expect(tgStudentRural.find((r) => r.schemeId === 'tg-epass-post-matric')?.status).toBe(
      'not_eligible'
    );

    const tgStudentUrban = evaluateAllSchemes(schemes, {
      state: 'telangana',
      residenceArea: 'urban',
      occupation: 'student',
      studentCourseLevel: 'ug_degree_prof',
      isRegularCollegeMode: true,
      socialCategory: 'obc',
      annualHouseholdIncome: 180000,
    });
    expect(tgStudentUrban.find((r) => r.schemeId === 'tg-epass-post-matric')?.status).toBe(
      'eligible'
    );
  });
});

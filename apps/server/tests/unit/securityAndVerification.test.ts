import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SchemeDefinitionSchema } from '@gsa/shared';
import { buildApp } from '../../src/app.js';
import { computeCer, computeWer, evaluateNluDataset, evaluateRuleDataset } from '../../src/eval/metrics.js';
import { evaluateRuleNode, evaluateScheme } from '../../src/engine/ruleEvaluator.js';
import { loadLocalDataFiles } from '../../src/storage/dynamoBootstrap.js';
import fs from 'node:fs/promises';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../../../data');

describe('Rule Verification Gate, Security, Eval Metrics & API Validation', async () => {
  const { fields, schemes } = await loadLocalDataFiles(DATA_DIR);

  it('validates all 29 bundled schemes strictly against SchemeDefinitionSchema', () => {
    for (const scheme of schemes) {
      const parsed = SchemeDefinitionSchema.safeParse(scheme);
      expect(parsed.success, `Schema invalid for ${scheme.id}: ${parsed.success ? '' : parsed.error.message}`).toBe(true);
      expect(scheme.verificationStatus).toBe('verified');
    }
  });

  it('blocks unverified and needs_review schemes from producing eligibility verdicts', () => {
    const pmKisan = schemes.find((s) => s.id === 'pm-kisan')!;
    const farmerProfile = {
      occupation: 'farmer',
      ownsAgriculturalLand: true,
      totalLandAcres: 2,
      isIncomeTaxPayer: false,
      isGovtEmployeeOrPensionerInFamily: false,
    };

    const unverifiedRes = evaluateScheme({ ...pmKisan, verificationStatus: 'unverified' }, farmerProfile);
    expect(unverifiedRes.status).toBe('blocked_unverified');
    expect(unverifiedRes.blockedReason?.en).toContain('not yet been verified');

    const reviewRes = evaluateScheme({ ...pmKisan, verificationStatus: 'needs_review' }, farmerProfile);
    expect(reviewRes.status).toBe('blocked_unverified');
    expect(reviewRes.blockedReason?.te.length).toBeGreaterThan(10);
    expect(reviewRes.blockedReason?.hi.length).toBeGreaterThan(10);

    const omittedRes = evaluateScheme({ ...pmKisan, verificationStatus: undefined }, farmerProfile);
    expect(omittedRes.status).toBe('blocked_unverified');
  });

  it('surfaces both failure reasons when a when-node condition is missing and branches fail differently', () => {
    const node = {
      type: 'when' as const,
      id: 'w_test',
      condition: {
        type: 'condition' as const,
        id: 'c_area',
        field: 'residenceArea',
        op: 'eq' as const,
        value: 'rural',
        label: { en: 'Area', te: 'ప్రాంతం', hi: 'क्षेत्र' },
        failReason: { en: 'Area fail', te: 'ప్రాంతం', hi: 'क्षेत्र' },
        remediation: { en: 'Fix area', te: 'ప్రాంతం', hi: 'क्षेत्र' },
      },
      then: {
        type: 'condition' as const,
        id: 'c_rural_inc',
        field: 'monthlyHouseholdIncome',
        op: 'lte' as const,
        value: 10000,
        label: { en: 'Rural limit', te: 'గ్రామీణ', hi: 'ग्रामीण' },
        failReason: { en: 'Over rural 10k', te: 'గ్రామీణ', hi: 'ग्रामीण' },
        remediation: { en: 'Below 10k', te: 'గ్రామీణ', hi: 'ग्रामीण' },
      },
      else: {
        type: 'condition' as const,
        id: 'c_urban_inc',
        field: 'monthlyHouseholdIncome',
        op: 'lte' as const,
        value: 12000,
        label: { en: 'Urban limit', te: 'పట్టణ', hi: 'शहरी' },
        failReason: { en: 'Over urban 12k', te: 'పట్టణ', hi: 'शहरी' },
        remediation: { en: 'Below 12k', te: 'పట్టణ', hi: 'शहरी' },
      },
    };
    const out = evaluateRuleNode(node, { monthlyHouseholdIncome: 15000 });
    expect(out.status).toBe('failed');
    expect(out.failedRules.map((r) => r.ruleId)).toEqual(['c_rural_inc', 'c_urban_inc']);
  });

  it('enforces admin passcode, Zod validation, fail-closed scheme authoring, verification toggle, and security headers', async () => {
    const { app } = await buildApp({
      skipBootstrap: true,
      configOverrides: {
        nodeEnv: 'test',
        adminPasscode: 'super-secret-test-key',
        requireAnalyticsAuth: true,
        persistLocalFallback: false,
      },
    });
    await app.ready();

    try {
      // Analytics requires auth when requireAnalyticsAuth=true
      const unauthAnalytics = await app.inject({ method: 'GET', url: '/api/admin/analytics' });
      expect(unauthAnalytics.statusCode).toBe(401);
      expect(unauthAnalytics.headers['x-content-type-options']).toBe('nosniff');
      expect(unauthAnalytics.headers['x-frame-options']).toBe('DENY');

      const authAnalytics = await app.inject({
        method: 'GET',
        url: '/api/admin/analytics',
        headers: { 'x-admin-passcode': 'super-secret-test-key' },
      });
      expect(authAnalytics.statusCode).toBe(200);
      expect(authAnalytics.json().catalogHealth.verifiedSchemes).toBe(29);

      // Auth verify endpoint
      expect(
        (await app.inject({ method: 'POST', url: '/api/admin/auth/verify', headers: { 'x-admin-passcode': 'wrong' } }))
          .statusCode
      ).toBe(401);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/api/admin/auth/verify',
            headers: { 'x-admin-passcode': 'super-secret-test-key' },
          })
        ).statusCode
      ).toBe(200);

      // Invalid /api/evaluate payload rejected via Zod
      expect(
        (await app.inject({ method: 'POST', url: '/api/evaluate', payload: { wrong: true } })).statusCode
      ).toBe(400);

      // Malformed scheme AST rejected via Zod
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/api/schemes',
            headers: { 'x-admin-passcode': 'super-secret-test-key' },
            payload: { id: 'bad', name: { en: 'Only EN' }, officialSourceUrl: 'http://insecure', eligibilityRule: {} },
          })
        ).statusCode
      ).toBe(400);

      // New scheme without verificationStatus defaults to 'unverified' (blocked)
      const draftScheme = {
        ...schemes[0],
        id: 'draft-unverified-scheme',
        verificationStatus: undefined,
        verifiedAt: undefined,
        verifiedBy: undefined,
      };
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/schemes',
        headers: { 'x-admin-passcode': 'super-secret-test-key' },
        payload: draftScheme,
      });
      expect(createRes.statusCode).toBe(201);
      expect(createRes.json().scheme.verificationStatus).toBe('unverified');

      const evalBlocked = await app.inject({
        method: 'POST',
        url: '/api/evaluate',
        payload: { profile: { state: 'andhra_pradesh', age: 65 } },
      });
      const blockedItem = evalBlocked
        .json()
        .evaluations.find((e: { schemeId: string }) => e.schemeId === 'draft-unverified-scheme');
      expect(blockedItem.status).toBe('blocked_unverified');
      expect(evalBlocked.json().summary.blockedCount).toBe(1);

      // Admin verifies the scheme -> immediately active
      const verifyRes = await app.inject({
        method: 'PATCH',
        url: '/api/schemes/draft-unverified-scheme/verification',
        headers: { 'x-admin-passcode': 'super-secret-test-key' },
        payload: { verificationStatus: 'verified', verifiedBy: 'Guide Review' },
      });
      expect(verifyRes.statusCode).toBe(200);
      expect(verifyRes.json().scheme.verificationStatus).toBe('verified');

      const evalNow = await app.inject({
        method: 'POST',
        url: '/api/evaluate',
        payload: { profile: { state: 'andhra_pradesh', age: 65 } },
      });
      expect(evalNow.json().summary.blockedCount).toBe(0);

      // Delete draft scheme
      const delRes = await app.inject({
        method: 'DELETE',
        url: '/api/schemes/draft-unverified-scheme',
        headers: { 'x-admin-passcode': 'super-secret-test-key' },
      });
      expect(delRes.statusCode).toBe(200);
      expect(delRes.json().deleted).toBe(true);
    } finally {
      await app.close();
    }
  });

  it('passes golden NLU and rule evaluation benchmarks cleanly and computes WER/CER accurately', async () => {
    const nluCases = JSON.parse(
      await fs.readFile(path.join(DATA_DIR, 'eval', 'nlu-eval-dataset.json'), 'utf-8')
    ).cases;
    const ruleCases = JSON.parse(
      await fs.readFile(path.join(DATA_DIR, 'eval', 'rule-eval-dataset.json'), 'utf-8')
    ).cases;

    const nluReport = evaluateNluDataset(nluCases, fields, schemes);
    const ruleReport = evaluateRuleDataset(ruleCases, schemes);

    expect(ruleReport.agreementRate).toBe(1);
    expect(nluReport.languageAccuracy).toBeGreaterThanOrEqual(0.95);
    expect(nluReport.confirmationAccuracy).toBe(1);
    expect(nluReport.f1).toBeGreaterThanOrEqual(0.95);

    expect(computeWer('two acres of land', 'two acres of land')).toBe(0);
    expect(computeWer('two acres of land', 'three acres of land')).toBeCloseTo(0.25, 2);
    expect(computeCer('abc', 'axc')).toBeCloseTo(0.3333, 3);
  });
});

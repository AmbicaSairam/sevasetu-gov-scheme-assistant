import { z } from 'zod';
import {
  LocalizedListSchema,
  LocalizedTextSchema,
  SUPPORTED_LANGUAGES,
  type RuleNode,
} from './types.js';

export const VerificationStatusSchema = z.enum(['verified', 'unverified', 'needs_review']);

export const ComparisonOpSchema = z.enum([
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
  'not_in',
  'between',
  'exists',
]);

export const PrimitiveFieldValueSchema = z.union([z.string(), z.number().finite(), z.boolean()]);

export const RuleNodeSchema: z.ZodType<RuleNode> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({
      type: z.literal('all'),
      id: z.string().min(1).max(128),
      label: LocalizedTextSchema.optional(),
      children: z.array(RuleNodeSchema).min(1),
    }),
    z.object({
      type: z.literal('any'),
      id: z.string().min(1).max(128),
      label: LocalizedTextSchema.optional(),
      failReason: LocalizedTextSchema.optional(),
      remediation: LocalizedTextSchema.optional(),
      children: z.array(RuleNodeSchema).min(1),
    }),
    z.object({
      type: z.literal('not'),
      id: z.string().min(1).max(128),
      label: LocalizedTextSchema.optional(),
      failReason: LocalizedTextSchema.optional(),
      remediation: LocalizedTextSchema.optional(),
      child: RuleNodeSchema,
    }),
    z.object({
      type: z.literal('when'),
      id: z.string().min(1).max(128),
      condition: RuleNodeSchema,
      then: RuleNodeSchema,
      else: RuleNodeSchema.optional(),
    }),
    z.object({
      type: z.literal('condition'),
      id: z.string().min(1).max(128),
      field: z.string().min(1).max(128),
      op: ComparisonOpSchema,
      value: z
        .union([
          PrimitiveFieldValueSchema,
          z.array(PrimitiveFieldValueSchema),
          z.tuple([z.number().finite(), z.number().finite()]),
        ])
        .optional(),
      label: LocalizedTextSchema,
      failReason: LocalizedTextSchema,
      remediation: LocalizedTextSchema,
    }),
    z.object({
      type: z.literal('weighted_sum_lt'),
      id: z.string().min(1).max(128),
      terms: z
        .array(
          z.object({
            field: z.string().min(1).max(128),
            weight: z.number().finite(),
          })
        )
        .min(1),
      threshold: z.number().finite(),
      label: LocalizedTextSchema,
      failReason: LocalizedTextSchema,
      remediation: LocalizedTextSchema,
    }),
  ])
);

export const SchemeJurisdictionSchema = z.enum(['central', 'andhra_pradesh', 'telangana']);

export const SchemeCategorySchema = z.enum([
  'pension',
  'farmer',
  'health',
  'education',
  'women_welfare',
  'housing',
  'livelihood',
  'clean_energy',
]);

export const RequiredDocumentSchema = z.object({
  name: LocalizedTextSchema,
  mandatory: z.boolean(),
  conditionNote: LocalizedTextSchema.optional(),
});

export const OfficeInfoSchema = z.object({
  name: LocalizedTextSchema,
  portalUrl: z.string().url().refine((u) => u.startsWith('https://'), {
    message: 'Office portal URL must use https://',
  }),
  helpline: z.string().min(1).max(64).optional(),
  timingNote: LocalizedTextSchema.optional(),
});

export const SchemeDefinitionSchema = z.object({
  id: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Scheme ID must use lowercase letters, digits, and hyphens'),
  name: LocalizedTextSchema,
  shortDescription: LocalizedTextSchema,
  jurisdiction: SchemeJurisdictionSchema,
  category: SchemeCategorySchema,
  benefitAmount: LocalizedTextSchema,
  benefitSummary: LocalizedTextSchema,
  officialSourceUrl: z.string().url().refine((u) => u.startsWith('https://'), {
    message: 'Official source URL must use https://',
  }),
  lastChecked: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'lastChecked must be formatted as YYYY-MM-DD'),
  verificationStatus: VerificationStatusSchema.optional(),
  verifiedBy: z.string().min(1).max(120).optional(),
  verifiedAt: z.string().min(1).max(64).optional(),
  reviewNote: z.string().max(500).optional(),
  department: LocalizedTextSchema,
  targetTags: z.array(z.string().min(1).max(64)).min(1),
  requiredDocuments: z.array(RequiredDocumentSchema).min(1),
  applicationSteps: LocalizedListSchema,
  officeToVisit: OfficeInfoSchema,
  eligibilityRule: RuleNodeSchema,
  priorityQuestionOrder: z.array(z.string().min(1)).optional(),
});

export const SchemeVerificationPatchSchema = z.object({
  verificationStatus: VerificationStatusSchema,
  verifiedBy: z.string().trim().min(1).max(120).optional(),
  reviewNote: z.string().trim().max(500).optional(),
  lastChecked: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'lastChecked must be formatted as YYYY-MM-DD')
    .optional(),
});

export const EvaluateRequestSchema = z.object({
  profile: z.record(PrimitiveFieldValueSchema.optional()),
});

export const ChatTurnRequestSchema = z.object({
  sessionId: z.string().min(1).max(128).optional(),
  message: z.string().trim().min(1).max(2000),
  language: z.enum(SUPPORTED_LANGUAGES).optional(),
  inputModality: z.enum(['text', 'voice']).optional().default('text'),
  profilePatch: z.record(PrimitiveFieldValueSchema).optional(),
  confirmations: z
    .array(
      z.object({
        field: z.string().min(1),
        accepted: z.boolean(),
        correctedValue: PrimitiveFieldValueSchema.optional(),
      })
    )
    .optional(),
});

export const ProfileUpdateRequestSchema = z.object({
  profile: z.record(z.union([PrimitiveFieldValueSchema, z.null()])),
  language: z.enum(SUPPORTED_LANGUAGES).optional(),
});

export const VoiceSynthesizeRequestSchema = z.object({
  text: z.string().trim().min(1).max(3000),
  language: z.enum(SUPPORTED_LANGUAGES),
});

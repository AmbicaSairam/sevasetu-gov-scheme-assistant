import { z } from 'zod';

export const SUPPORTED_LANGUAGES = ['en', 'te', 'hi'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const LocalizedTextSchema = z.object({
  en: z.string().min(1),
  te: z.string().min(1),
  hi: z.string().min(1),
});
export type LocalizedText = z.infer<typeof LocalizedTextSchema>;

export const LocalizedListSchema = z.object({
  en: z.array(z.string().min(1)).min(1),
  te: z.array(z.string().min(1)).min(1),
  hi: z.array(z.string().min(1)).min(1),
});
export type LocalizedList = z.infer<typeof LocalizedListSchema>;

export type PrimitiveFieldValue = string | number | boolean;

export type FieldType = 'number' | 'boolean' | 'enum' | 'string';

export interface FieldOption {
  value: string;
  label: LocalizedText;
  synonyms: {
    en: string[];
    te: string[];
    hi: string[];
  };
}

export interface FieldDefinition {
  key: string;
  type: FieldType;
  label: LocalizedText;
  questionPrompt: LocalizedText;
  confirmationPrompt?: LocalizedText;
  requiresConfirmation?: boolean;
  unit?: LocalizedText;
  min?: number;
  max?: number;
  options?: FieldOption[];
  synonyms: {
    en: string[];
    te: string[];
    hi: string[];
  };
}

export type ComparisonOp =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'in'
  | 'not_in'
  | 'between'
  | 'exists';

export type RuleNode =
  | {
      type: 'all';
      id: string;
      label?: LocalizedText;
      children: RuleNode[];
    }
  | {
      type: 'any';
      id: string;
      label?: LocalizedText;
      failReason?: LocalizedText;
      remediation?: LocalizedText;
      children: RuleNode[];
    }
  | {
      type: 'not';
      id: string;
      label?: LocalizedText;
      failReason?: LocalizedText;
      remediation?: LocalizedText;
      child: RuleNode;
    }
  | {
      type: 'when';
      id: string;
      condition: RuleNode;
      then: RuleNode;
      else?: RuleNode;
    }
  | {
      type: 'condition';
      id: string;
      field: string;
      op: ComparisonOp;
      value?: PrimitiveFieldValue | PrimitiveFieldValue[] | [number, number];
      label: LocalizedText;
      failReason: LocalizedText;
      remediation: LocalizedText;
    }
  | {
      type: 'weighted_sum_lt';
      id: string;
      terms: Array<{ field: string; weight: number }>;
      threshold: number;
      label: LocalizedText;
      failReason: LocalizedText;
      remediation: LocalizedText;
    };

export type SchemeJurisdiction = 'central' | 'andhra_pradesh' | 'telangana';

export type SchemeCategory =
  | 'pension'
  | 'farmer'
  | 'health'
  | 'education'
  | 'women_welfare'
  | 'housing'
  | 'livelihood'
  | 'clean_energy';

export interface RequiredDocument {
  name: LocalizedText;
  mandatory: boolean;
  conditionNote?: LocalizedText;
}

export interface OfficeInfo {
  name: LocalizedText;
  portalUrl: string;
  helpline?: string;
  timingNote?: LocalizedText;
}

export type VerificationStatus = 'verified' | 'unverified' | 'needs_review';

export interface SchemeDefinition {
  id: string;
  name: LocalizedText;
  shortDescription: LocalizedText;
  jurisdiction: SchemeJurisdiction;
  category: SchemeCategory;
  benefitAmount: LocalizedText;
  benefitSummary: LocalizedText;
  officialSourceUrl: string;
  lastChecked: string;
  verificationStatus?: VerificationStatus;
  verifiedBy?: string;
  verifiedAt?: string;
  reviewNote?: string;
  department: LocalizedText;
  targetTags: string[];
  requiredDocuments: RequiredDocument[];
  applicationSteps: LocalizedList;
  officeToVisit: OfficeInfo;
  eligibilityRule: RuleNode;
  priorityQuestionOrder?: string[];
}

export type EligibilityStatus =
  | 'eligible'
  | 'not_eligible'
  | 'needs_more_info'
  | 'blocked_unverified';

export interface RuleEvaluationTrace {
  ruleId: string;
  label: LocalizedText;
  status: 'passed' | 'failed' | 'missing_data';
  missingFields: string[];
  actualValue?: PrimitiveFieldValue | null;
  failReason?: LocalizedText;
  remediation?: LocalizedText;
}

export interface SchemeEvaluationResult {
  schemeId: string;
  schemeName: LocalizedText;
  jurisdiction: SchemeJurisdiction;
  category: SchemeCategory;
  status: EligibilityStatus;
  matchScore: number;
  benefitAmount: LocalizedText;
  benefitSummary: LocalizedText;
  officialSourceUrl: string;
  lastChecked: string;
  verificationStatus: VerificationStatus;
  verifiedBy?: string;
  verifiedAt?: string;
  blockedReason?: LocalizedText;
  department: LocalizedText;
  passedRules: RuleEvaluationTrace[];
  failedRules: RuleEvaluationTrace[];
  missingFields: string[];
  requiredDocuments: RequiredDocument[];
  applicationSteps: LocalizedList;
  officeToVisit: OfficeInfo;
}

export type CitizenProfile = Record<string, PrimitiveFieldValue | undefined>;

export interface PendingConfirmation {
  id: string;
  field: string;
  proposedValue: PrimitiveFieldValue;
  displayValue: string;
  prompt: LocalizedText;
}

export interface ExtractedFieldDelta {
  field: string;
  value: PrimitiveFieldValue;
  confidence: number;
  sourceSpan?: string;
  needsConfirmation: boolean;
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  language: SupportedLanguage;
  timestamp: string;
  inputModality: 'text' | 'voice';
  extractedUpdates?: ExtractedFieldDelta[];
  pendingConfirmations?: PendingConfirmation[];
  audioUrl?: string;
}

export interface SessionRecord {
  sessionId: string;
  language: SupportedLanguage;
  profile: CitizenProfile;
  confirmedFields: Record<string, boolean>;
  pendingConfirmations: PendingConfirmation[];
  focusedCategories: string[];
  focusedSchemeIds: string[];
  messages: ConversationMessage[];
  evaluations: SchemeEvaluationResult[];
  followUpQuestion?: {
    field: string;
    prompt: string;
    options?: Array<{ value: string; label: string }>;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChatTurnRequest {
  sessionId?: string;
  message: string;
  language?: SupportedLanguage;
  inputModality?: 'text' | 'voice';
  profilePatch?: CitizenProfile;
  confirmations?: Array<{ field: string; accepted: boolean; correctedValue?: PrimitiveFieldValue }>;
}

export interface ChatTurnResponse {
  sessionId: string;
  language: SupportedLanguage;
  replyText: string;
  audioUrl?: string;
  audioBase64?: string;
  audioMimeType?: string;
  ttsProvider?: string;
  nluProvider?: string;
  profile: CitizenProfile;
  confirmedFields: Record<string, boolean>;
  pendingConfirmations: PendingConfirmation[];
  followUpQuestion?: {
    field: string;
    prompt: string;
    options?: Array<{ value: string; label: string }>;
  } | null;
  evaluations: SchemeEvaluationResult[];
  summary: {
    eligibleCount: number;
    needsInfoCount: number;
    notEligibleCount: number;
    blockedCount: number;
  };
  messages: ConversationMessage[];
}

export interface AdminAnalyticsSummary {
  totalSessions: number;
  totalTurns: number;
  voiceTurns: number;
  textTurns: number;
  languageBreakdown: Record<SupportedLanguage, number>;
  outcomeBreakdown: {
    eligible: number;
    needsMoreInfo: number;
    notEligible: number;
    blocked: number;
  };
  catalogHealth: {
    totalSchemes: number;
    verifiedSchemes: number;
    unverifiedSchemes: number;
    needsReviewSchemes: number;
  };
  topQueriedSchemes: Array<{
    schemeId: string;
    schemeName: LocalizedText;
    jurisdiction: SchemeJurisdiction;
    queryCount: number;
    eligibleCount: number;
    notEligibleCount: number;
  }>;
  topCategories: Array<{
    category: string;
    count: number;
  }>;
  recentActivity: Array<{
    timestamp: string;
    language: SupportedLanguage;
    modality: 'text' | 'voice';
    eligibleFound: number;
  }>;
  awsStatus: {
    mode: 'local' | 'aws';
    storageMode: 'aws' | 'local-aws-emulators' | 'local-file';
    region: string;
    services: Record<string, { configured: boolean; provider: string }>;
  };
}

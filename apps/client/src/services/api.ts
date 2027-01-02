import type {
  AdminAnalyticsSummary,
  ChatTurnRequest,
  ChatTurnResponse,
  FieldDefinition,
  PrimitiveFieldValue,
  SchemeDefinition,
  SupportedLanguage,
  VerificationStatus,
} from '@gsa/shared';

const API_BASE = import.meta.env.VITE_API_BASE ?? '';

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    const message =
      errBody.error && errBody.error !== 'Internal Server Error'
        ? errBody.error
        : errBody.message ?? errBody.error;
    throw new Error(message ?? `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export async function fetchHealth() {
  const res = await fetch(`${API_BASE}/api/health`);
  return handleJson<{
    status: string;
    awsMode: 'local' | 'aws';
    storageMode?: 'aws' | 'local-aws-emulators' | 'local-file';
    region: string;
    catalog: {
      schemesCount: number;
      verifiedSchemesCount?: number;
      unverifiedSchemesCount?: number;
      fieldsCount: number;
    };
    services: Record<string, unknown>;
  }>(res);
}

export async function fetchFieldSchema(): Promise<FieldDefinition[]> {
  const res = await fetch(`${API_BASE}/api/schema/fields`);
  const data = await handleJson<{ fields: FieldDefinition[] }>(res);
  return data.fields;
}

export async function fetchSchemes(params?: {
  jurisdiction?: string;
  category?: string;
  verificationStatus?: string;
  search?: string;
}): Promise<SchemeDefinition[]> {
  const qs = new URLSearchParams();
  if (params?.jurisdiction) qs.set('jurisdiction', params.jurisdiction);
  if (params?.category) qs.set('category', params.category);
  if (params?.verificationStatus) qs.set('verificationStatus', params.verificationStatus);
  if (params?.search) qs.set('search', params.search);
  const query = qs.toString();
  const res = await fetch(`${API_BASE}/api/schemes${query ? `?${query}` : ''}`);
  const data = await handleJson<{ schemes: SchemeDefinition[] }>(res);
  return data.schemes;
}

export async function sendChatTurn(
  payload: ChatTurnRequest,
  options?: { synthesizeAudio?: boolean }
): Promise<ChatTurnResponse> {
  const qs = options?.synthesizeAudio ? '?audio=true' : '';
  const res = await fetch(`${API_BASE}/api/chat${qs}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<ChatTurnResponse>(res);
}

export async function sendVoiceTurn(params: {
  audioBlob: Blob;
  language: SupportedLanguage;
  sessionId?: string;
}): Promise<
  ChatTurnResponse & {
    transcription: { transcript: string; detectedLanguage: SupportedLanguage; provider: string };
  }
> {
  const form = new FormData();
  form.append('language', params.language);
  if (params.sessionId) form.append('sessionId', params.sessionId);
  form.append('audio', params.audioBlob, 'citizen-query.wav');

  const res = await fetch(`${API_BASE}/api/voice/turn`, {
    method: 'POST',
    body: form,
  });
  return handleJson(res);
}

export async function updateProfilePatch(params: {
  sessionId: string;
  profile: Record<string, PrimitiveFieldValue | null>;
  language?: SupportedLanguage;
}): Promise<ChatTurnResponse> {
  const res = await fetch(`${API_BASE}/api/sessions/${params.sessionId}/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile: params.profile, language: params.language }),
  });
  return handleJson<ChatTurnResponse>(res);
}

export async function synthesizeVoice(text: string, language: SupportedLanguage) {
  const res = await fetch(`${API_BASE}/api/voice/synthesize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language }),
  });
  return handleJson<{
    audioBase64?: string;
    audioUrl?: string;
    mimeType: string;
    provider: string;
    resolvedLanguage?: SupportedLanguage;
    voiceName?: string;
    fallbackToBrowserSpeech: boolean;
  }>(res);
}

export async function fetchAdminAnalytics(passcode?: string): Promise<AdminAnalyticsSummary> {
  const headers: Record<string, string> = {};
  if (passcode) headers['x-admin-passcode'] = passcode;
  const res = await fetch(`${API_BASE}/api/admin/analytics`, { headers });
  return handleJson<AdminAnalyticsSummary>(res);
}

export async function verifyAdminPasscode(passcode: string): Promise<boolean> {
  const res = await fetch(`${API_BASE}/api/admin/auth/verify`, {
    method: 'POST',
    headers: { 'x-admin-passcode': passcode },
  });
  return res.ok;
}

export async function createOrUpdateScheme(scheme: SchemeDefinition, passcode: string) {
  const res = await fetch(`${API_BASE}/api/schemes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-passcode': passcode,
    },
    body: JSON.stringify(scheme),
  });
  return handleJson<{ saved: boolean; scheme: SchemeDefinition }>(res);
}

export async function updateSchemeVerification(
  schemeId: string,
  patch: {
    verificationStatus: VerificationStatus;
    verifiedBy?: string;
    reviewNote?: string;
    lastChecked?: string;
  },
  passcode: string
) {
  const res = await fetch(`${API_BASE}/api/schemes/${encodeURIComponent(schemeId)}/verification`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-passcode': passcode,
    },
    body: JSON.stringify(patch),
  });
  return handleJson<{ updated: boolean; scheme: SchemeDefinition }>(res);
}

export async function deleteScheme(schemeId: string, passcode: string) {
  const res = await fetch(`${API_BASE}/api/schemes/${encodeURIComponent(schemeId)}`, {
    method: 'DELETE',
    headers: {
      'x-admin-passcode': passcode,
    },
  });
  return handleJson<{ deleted: boolean; schemeId: string }>(res);
}
